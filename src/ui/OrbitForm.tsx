import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, ORBIT_METHODS, type OrbitFrame, type OrbitMethod } from '../db/db';
import { saveOrbit, toJ2000State } from '../db/orbits';
import { EARTH_RADIUS_KM, norm, parseSixNumbers, stateToElements } from '../lib/orbit';
import { useClock } from '../state/clock';
import { useUi } from '../state/ui';
import { Field } from './ObservationForm';
import { btn, input } from './styles';

const COMPONENTS = ['rx', 'ry', 'rz', 'vx', 'vy', 'vz'] as const;
const COMPONENT_LABELS = ['r x (km)', 'r y (km)', 'r z (km)', 'v x (km/s)', 'v y (km/s)', 'v z (km/s)'];

/** "YYYY-MM-DDTHH:MM:SS.sss" (UTC) → Date, or null. */
function parseEpoch(value: string): Date | null {
  if (!value) return null;
  const ms = Date.parse(`${value}Z`);
  return Number.isFinite(ms) ? new Date(ms) : null;
}

/** Warnings that don't block the save (SPEC §8.2). */
export function orbitWarnings(nums: number[]): string[] {
  const r: [number, number, number] = [nums[0], nums[1], nums[2]];
  const v: [number, number, number] = [nums[3], nums[4], nums[5]];
  if (norm(r) < EARTH_RADIUS_KM) return [];
  const el = stateToElements(r, v);
  const out: string[] = [];
  if (!(el.e < 1)) out.push(`e = ${el.e.toFixed(4)}: not a closed orbit.`);
  if (el.perigeeAlt < 100) out.push(`Perigee altitude ${el.perigeeAlt.toFixed(1)} km is below 100 km.`);
  return out;
}

function FormBody({ initialObjectId }: { initialObjectId?: string }) {
  const { setOrbitForm, setOrbitReveal, selectOrbit, planning } = useUi();
  const setTime = useClock((s) => s.setTime);
  const satellites = useLiveQuery(() => db.objects.where('cls').equals('satellite').sortBy('name'), []);
  const [objectId, setObjectId] = useState(initialObjectId ?? '');
  const [epoch, setEpoch] = useState('');
  const [frame, setFrame] = useState<OrbitFrame>('J2000');
  const [vec, setVec] = useState<string[]>(['', '', '', '', '', '']);
  const [method, setMethod] = useState<OrbitMethod | ''>('');
  const [methodOther, setMethodOther] = useState('');
  const [obsIds, setObsIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const observations = useLiveQuery(
    () => (objectId ? db.observations.where('objectId').equals(objectId).sortBy('time') : []),
    [objectId],
  );

  useEffect(() => {
    if (!objectId && satellites?.length === 1) setObjectId(satellites[0].id);
  }, [satellites, objectId]);

  const nums = vec.map((s) => (s.trim() === '' ? NaN : Number(s)));
  const complete = nums.every(Number.isFinite);
  const warnings = useMemo(() => {
    if (!complete) return [];
    const at = parseEpoch(epoch);
    const st = at ? toJ2000State(frame, nums, at.toISOString()) : null;
    return st ? orbitWarnings([...st.r, ...st.v]) : orbitWarnings(nums);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vec.join(','), frame, epoch, complete]);

  const close = () => setOrbitForm({ mode: 'closed' });

  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const six = parseSixNumbers(e.clipboardData.getData('text'));
    if (!six) return; // anything else pastes normally into the field
    e.preventDefault();
    setVec(six.map(String));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objectId) return setError('Choose a satellite.');
    const at = parseEpoch(epoch);
    if (!at) return setError('Epoch is required.');
    if (!complete) return setError('Enter all six components of r and v.');
    if (norm([nums[0], nums[1], nums[2]]) < EARTH_RADIUS_KM)
      return setError(`|r| is below Earth's radius (${EARTH_RADIUS_KM} km).`);
    if (!method) return setError('Method is required.');
    if (method === 'other' && !methodOther.trim()) return setError('Describe the method.');
    setSaving(true);
    try {
      const iso = at.toISOString();
      const id = await saveOrbit(
        {
          objectId,
          epoch: iso,
          frame,
          input: nums,
          method,
          methodOther: method === 'other' ? methodOther.trim() : '',
          observationIds: obsIds,
          notes,
        },
        planning,
      );
      selectOrbit(objectId, id);
      setTime(at.getTime());
      close();
      setOrbitReveal(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  if (!satellites) return null;

  return (
    <form onSubmit={submit} aria-label="Orbit solution" className="flex flex-col gap-3" noValidate>
      <h2 className="text-base font-semibold">New orbit solution</h2>
      {satellites.length === 0 ? (
        <p className="text-sm text-muted">No Satellite-class objects yet. Log an observation of one first.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Field text="Satellite">
              <select
                className={`${input} w-56`}
                value={objectId}
                onChange={(e) => {
                  setObjectId(e.target.value);
                  setObsIds([]);
                }}
              >
                <option value="">Choose…</option>
                {satellites.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field text="Epoch (UTC)">
              <input
                type="datetime-local"
                step={0.001}
                className={`${input} font-mono`}
                value={epoch}
                onChange={(e) => setEpoch(e.target.value)}
              />
            </Field>
            <button
              type="button"
              className={btn}
              onClick={() => setEpoch(new Date().toISOString().slice(0, 23))}
            >
              Now
            </button>
            <Field text="Frame">
              <select
                className={input}
                value={frame}
                onChange={(e) => setFrame(e.target.value as OrbitFrame)}
              >
                <option value="J2000">J2000</option>
                <option value="TEME">TEME (converted to J2000 on save)</option>
              </select>
            </Field>
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="text-xs text-muted">
              State vector (paste a line of 6 numbers into any field)
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {COMPONENTS.map((c, k) => (
                <Field key={c} text={COMPONENT_LABELS[k]}>
                  <input
                    className={`${input} font-mono`}
                    inputMode="decimal"
                    value={vec[k]}
                    onPaste={onPaste}
                    onChange={(e) => setVec((v) => v.map((x, j) => (j === k ? e.target.value : x)))}
                  />
                </Field>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-end gap-3">
            <Field text="Method">
              <select
                className={input}
                value={method}
                onChange={(e) => setMethod(e.target.value as OrbitMethod)}
              >
                <option value="">Choose…</option>
                {ORBIT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
            {method === 'other' && (
              <Field text="Method (other)">
                <input
                  className={input}
                  value={methodOther}
                  onChange={(e) => setMethodOther(e.target.value)}
                />
              </Field>
            )}
          </div>

          {objectId && (
            <fieldset className="flex flex-col gap-1">
              <legend className="text-xs text-muted">Observations used</legend>
              {observations && observations.length > 0 ? (
                <ul className="flex max-h-32 flex-col gap-0.5 overflow-auto text-sm">
                  {observations.map((o) => (
                    <li key={o.id}>
                      <label className="flex items-center gap-2 font-mono">
                        <input
                          type="checkbox"
                          checked={obsIds.includes(o.id)}
                          onChange={(e) =>
                            setObsIds((ids) =>
                              e.target.checked ? [...ids, o.id] : ids.filter((x) => x !== o.id),
                            )
                          }
                        />
                        {o.time.slice(0, 23).replace('T', ' ')} UTC
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">No observations of this satellite.</p>
              )}
            </fieldset>
          )}

          <Field text="Notes">
            <textarea className={`${input} h-16`} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          {warnings.length > 0 && (
            <ul className="text-sm text-outlier" data-testid="orbit-warnings">
              {warnings.map((w) => (
                <li key={w}>⚠ {w}</li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={btn} disabled={saving || satellites.length === 0}>
          Save
        </button>
        <button type="button" className={btn} onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** The orbit solution form as a modal. */
export function OrbitDialog() {
  const form = useUi((s) => s.orbitForm);
  const setOrbitForm = useUi((s) => s.setOrbitForm);
  useEffect(() => {
    if (form.mode === 'closed') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOrbitForm({ mode: 'closed' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [form.mode, setOrbitForm]);
  if (form.mode === 'closed') return null;
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-auto bg-bg/80 p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New orbit solution"
        className="w-full max-w-3xl rounded border border-border bg-panel p-4"
      >
        <FormBody initialObjectId={form.objectId} />
      </div>
    </div>
  );
}
