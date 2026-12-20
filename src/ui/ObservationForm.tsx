import { cloneElement, useEffect, useId, useMemo, useState, type ReactElement } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  db,
  METHODS,
  OBJECT_CLASSES,
  type Method,
  type ObjectClass,
  type Observation,
  type Photo,
} from '../db/db';
import {
  createObject,
  findObjectByName,
  lastUncertaintyFor,
  PHOTO_TYPES,
  saveObservation,
  type NewPhoto,
} from '../db/observations';
import { parseDec, parseRa, toJ2000, type Equinox } from '../lib/angles';
import { formatDec, formatRa } from '../lib/format';
import { useClock } from '../state/clock';
import { useUi, type NewObjectPrefill } from '../state/ui';
import { Thumb } from './photos';
import { btn, input, label } from './styles';

const NEW = '__new';

interface Draft {
  objectId: string;
  newName: string;
  newClass: ObjectClass;
  /** Reference to link a new object to (chosen from search). Shown by name only. */
  newRef: NewObjectPrefill['ref'];
  time: string;
  siteId: string;
  raText: string;
  decText: string;
  equinox: Equinox;
  uncertainty: string;
  method: Method | '';
  methodOther: string;
  instrument: string;
  seeing: string;
  transparency: string;
  bortle: string;
  conditionsNotes: string;
  notes: string;
  includeInEstimate: boolean;
}

/** ISO UTC → datetime-local value (UTC), to the second or millisecond. */
export function toInputTime(iso: string, ms: boolean): string {
  return ms ? iso.slice(0, 23) : iso.slice(0, 19);
}

export function fromInputTime(value: string): Date | null {
  if (!value) return null;
  const ms = Date.parse(`${value}Z`);
  return Number.isFinite(ms) ? new Date(ms) : null;
}

function draftFrom(
  obs: Observation | undefined,
  objectId: string | undefined,
  ms: boolean,
  prefill?: NewObjectPrefill,
): Draft {
  if (obs) {
    const n = (v: number | null) => (v == null ? '' : String(v));
    return {
      objectId: obs.objectId,
      newName: '',
      newClass: 'fixed',
      newRef: null,
      time: toInputTime(obs.time, ms),
      siteId: obs.siteId,
      raText: obs.raText,
      decText: obs.decText,
      equinox: obs.equinox,
      uncertainty: String(obs.uncertainty),
      method: obs.method,
      methodOther: obs.methodOther,
      instrument: obs.instrument,
      seeing: n(obs.conditions.seeing),
      transparency: n(obs.conditions.transparency),
      bortle: n(obs.conditions.bortle),
      conditionsNotes: obs.conditions.notes,
      notes: obs.notes,
      includeInEstimate: obs.includeInEstimate,
    };
  }
  return {
    objectId: prefill ? NEW : (objectId ?? ''),
    newName: prefill?.name ?? '',
    newClass: prefill?.cls ?? 'fixed',
    newRef: prefill?.ref ?? null,
    time: '',
    siteId: '',
    raText: '',
    decText: '',
    equinox: 'J2000',
    uncertainty: '',
    method: '',
    methodOther: '',
    instrument: '',
    seeing: '',
    transparency: '',
    bortle: '',
    conditionsNotes: '',
    notes: '',
    includeInEstimate: true,
  };
}

export function Field({
  text,
  children,
  extra,
  className,
}: {
  text: string;
  children: ReactElement<{ id?: string }>;
  extra?: React.ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={`${label} ${className ?? ''}`}>
      <label htmlFor={id}>{text}</label>
      {cloneElement(children, { id })}
      {extra}
    </div>
  );
}

function RatingSelect({
  name,
  max,
  value,
  onChange,
}: {
  name: string;
  max: number;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field text={name}>
      <select className={input} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {Array.from({ length: max }, (_, i) => (
          <option key={i + 1} value={i + 1}>
            {i + 1}
          </option>
        ))}
      </select>
    </Field>
  );
}

function FormBody({
  editing,
  initialObjectId,
  prefill,
}: {
  editing?: Observation;
  initialObjectId?: string;
  prefill?: NewObjectPrefill;
}) {
  const { setForm, selectObservation, planning, setReveal } = useUi();
  const setTime = useClock((s) => s.setTime);
  const objects = useLiveQuery(() => db.objects.orderBy('name').toArray(), []);
  const sites = useLiveQuery(() => db.sites.orderBy('name').toArray(), []);
  const existingPhotos = useLiveQuery(
    () =>
      editing
        ? db.photos.where('observationId').equals(editing.id).toArray()
        : Promise.resolve([] as Photo[]),
    [editing],
  );

  const editingObj = objects?.find((o) => o.id === editing?.objectId);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(editing, initialObjectId, false, prefill));
  const [uncertaintyTouched, setUncertaintyTouched] = useState(!!editing);
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const [removeIds, setRemoveIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const selectedObj = objects?.find((o) => o.id === draft.objectId);
  const cls: ObjectClass | undefined = draft.objectId === NEW ? draft.newClass : selectedObj?.cls;
  const wantMs = cls === 'satellite';

  // Editing a satellite observation: show its stored milliseconds.
  useEffect(() => {
    if (editing && editingObj?.cls === 'satellite')
      setDraft((d) => ({ ...d, time: toInputTime(editing.time, true) }));
  }, [editing, editingObj?.cls]);

  // Default site.
  useEffect(() => {
    if (!draft.siteId && sites && sites.length > 0) {
      const def = sites.find((s) => s.isDefault) ?? sites[0];
      setDraft((d) => (d.siteId ? d : { ...d, siteId: def.id }));
    }
  }, [sites, draft.siteId]);

  // Default uncertainty: the last value used with the same method.
  useEffect(() => {
    if (uncertaintyTouched || !draft.method) return;
    let live = true;
    void lastUncertaintyFor(draft.method).then((u) => {
      if (live) setDraft((d) => ({ ...d, uncertainty: u === undefined ? '' : String(u) }));
    });
    return () => {
      live = false;
    };
  }, [draft.method, uncertaintyTouched]);

  const ra = useMemo(() => parseRa(draft.raText), [draft.raText]);
  const dec = useMemo(() => parseDec(draft.decText), [draft.decText]);

  const close = () => setForm({ mode: 'closed' });

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const bad = [...files].filter((f) => !PHOTO_TYPES.includes(f.type));
    if (bad.length) setError(`Not a JPEG, PNG or WebP image: ${bad.map((f) => f.name).join(', ')}`);
    else setError(null);
    const good = [...files].filter((f) => PHOTO_TYPES.includes(f.type));
    setNewPhotos((p) => [...p, ...good.map((file) => ({ file, caption: '' }))]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fail = (msg: string) => {
      setError(msg);
      return;
    };
    if (!draft.objectId) return fail('Choose an object.');
    if (draft.objectId === NEW) {
      if (!draft.newName.trim()) return fail('Object name is required.');
      if (await findObjectByName(draft.newName)) return fail('An object with that name already exists.');
    }
    const time = fromInputTime(draft.time);
    if (!time) return fail('Time is required.');
    if (!draft.siteId) return fail('Site is required.');
    if (!ra.ok) return fail(ra.error);
    if (!dec.ok) return fail(dec.error);
    const unc = Number(draft.uncertainty);
    if (draft.uncertainty.trim() === '' || !(unc > 0))
      return fail('Uncertainty must be a positive number of arcminutes.');
    if (!draft.method) return fail('Method is required.');
    if (draft.method === 'other' && !draft.methodOther.trim()) return fail('Describe the method.');

    setSaving(true);
    try {
      const objectId =
        draft.objectId === NEW
          ? await createObject(draft.newName, draft.newClass, draft.newRef?.key ?? null)
          : draft.objectId;
      if (!wantMs) time.setUTCMilliseconds(0);
      const j2000 = toJ2000(ra.deg, dec.deg, draft.equinox, time);
      const num = (v: string) => (v === '' ? null : Number(v));
      const id = await saveObservation(
        {
          objectId,
          time: time.toISOString(),
          siteId: draft.siteId,
          raText: draft.raText.trim(),
          decText: draft.decText.trim(),
          equinox: draft.equinox,
          ra: j2000.ra,
          dec: j2000.dec,
          uncertainty: unc,
          method: draft.method,
          methodOther: draft.method === 'other' ? draft.methodOther.trim() : '',
          instrument: draft.instrument.trim(),
          conditions: {
            seeing: num(draft.seeing),
            transparency: num(draft.transparency),
            bortle: num(draft.bortle),
            notes: draft.conditionsNotes.trim(),
          },
          notes: draft.notes,
          includeInEstimate: draft.includeInEstimate,
        },
        { id: editing?.id, planning, newPhotos, removePhotoIds: removeIds },
      );
      selectObservation(objectId, id);
      setTime(time.getTime());
      close();
      setReveal(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  if (!objects || !sites) return null;

  const keptPhotos = (existingPhotos ?? []).filter((p) => !removeIds.includes(p.id));

  return (
    <form onSubmit={submit} aria-label="Observation" className="flex flex-col gap-3" noValidate>
      <h2 className="text-base font-semibold">{editing ? 'Edit observation' : 'New observation'}</h2>

      <div className="flex flex-wrap gap-3">
        <Field text="Object">
          <select
            className={`${input} w-56`}
            value={draft.objectId}
            onChange={(e) => set('objectId', e.target.value)}
          >
            <option value="">Choose…</option>
            {objects.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
            <option value={NEW}>New object…</option>
          </select>
        </Field>
        {draft.objectId === NEW && (
          <>
            <Field text="Name">
              <input
                className={`${input} w-48`}
                value={draft.newName}
                onChange={(e) => set('newName', e.target.value)}
              />
            </Field>
            <Field text="Class">
              <select
                className={input}
                value={draft.newClass}
                onChange={(e) => {
                  set('newClass', e.target.value as ObjectClass);
                  set('newRef', null);
                }}
              >
                {OBJECT_CLASSES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            {draft.newRef && (
              <p className="self-end py-1 text-sm text-muted" data-testid="new-object-ref">
                Links to {draft.newRef.label}{' '}
                <button type="button" className="underline" onClick={() => set('newRef', null)}>
                  Don’t link
                </button>
              </p>
            )}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Field text="Time (UTC)">
          <input
            type="datetime-local"
            step={wantMs ? 0.001 : 1}
            className={`${input} font-mono`}
            value={draft.time}
            onChange={(e) => set('time', e.target.value)}
          />
        </Field>
        <button
          type="button"
          className={btn}
          onClick={() => set('time', toInputTime(new Date().toISOString(), wantMs))}
        >
          Now
        </button>
        <Field text="Site">
          {sites.length === 0 ? (
            <span className="py-1 text-sm text-danger">Add a site in Settings first.</span>
          ) : (
            <select className={input} value={draft.siteId} onChange={(e) => set('siteId', e.target.value)}>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <Field
          text="RA"
          extra={
            <span className="h-4 font-mono" data-testid="ra-preview">
              {draft.raText && (ra.ok ? formatRa(ra.deg) : ra.error)}
            </span>
          }
        >
          <input
            className={`${input} w-36 font-mono`}
            value={draft.raText}
            placeholder="hh:mm:ss.s"
            onChange={(e) => set('raText', e.target.value)}
          />
        </Field>
        <Field
          text="Dec"
          extra={
            <span className="h-4 font-mono" data-testid="dec-preview">
              {draft.decText && (dec.ok ? formatDec(dec.deg) : dec.error)}
            </span>
          }
        >
          <input
            className={`${input} w-36 font-mono`}
            value={draft.decText}
            placeholder="±dd:mm:ss"
            onChange={(e) => set('decText', e.target.value)}
          />
        </Field>
        <Field text="Equinox">
          <select
            className={input}
            value={draft.equinox}
            onChange={(e) => set('equinox', e.target.value as Equinox)}
          >
            <option value="J2000">J2000</option>
            <option value="date">Of date</option>
          </select>
        </Field>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Field text="Method">
          <select
            className={`${input} w-56`}
            value={draft.method}
            onChange={(e) => set('method', e.target.value as Method)}
          >
            <option value="">Choose…</option>
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        {draft.method === 'other' && (
          <Field text="Method (describe)">
            <input
              className={`${input} w-48`}
              value={draft.methodOther}
              onChange={(e) => set('methodOther', e.target.value)}
            />
          </Field>
        )}
        <Field text="Uncertainty (′)">
          <input
            className={`${input} w-24 font-mono`}
            inputMode="decimal"
            value={draft.uncertainty}
            onChange={(e) => {
              setUncertaintyTouched(true);
              set('uncertainty', e.target.value);
            }}
          />
        </Field>
        <Field text="Instrument">
          <input
            className={`${input} w-48`}
            value={draft.instrument}
            onChange={(e) => set('instrument', e.target.value)}
          />
        </Field>
      </div>

      <fieldset className="flex flex-wrap items-end gap-3">
        <legend className="mb-1 text-xs font-semibold text-muted">Conditions</legend>
        <RatingSelect name="Seeing" max={5} value={draft.seeing} onChange={(v) => set('seeing', v)} />
        <RatingSelect
          name="Transparency"
          max={5}
          value={draft.transparency}
          onChange={(v) => set('transparency', v)}
        />
        <RatingSelect name="Bortle" max={9} value={draft.bortle} onChange={(v) => set('bortle', v)} />
        <Field text="Conditions notes" className="flex-1">
          <input
            className={input}
            value={draft.conditionsNotes}
            onChange={(e) => set('conditionsNotes', e.target.value)}
          />
        </Field>
      </fieldset>

      <Field text="Notes">
        <textarea
          className={`${input} h-16`}
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
      </Field>

      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2 text-sm">
          <span className={btn}>Add photos</span>
          <input
            type="file"
            multiple
            accept={PHOTO_TYPES.join(',')}
            aria-label="Photos"
            className="sr-only"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <span className="text-xs text-muted">JPEG, PNG or WebP</span>
        </label>
        {(keptPhotos.length > 0 || newPhotos.length > 0) && (
          <ul className="flex flex-col gap-1" aria-label="Photos to save">
            {keptPhotos.map((p) => (
              <li key={p.id} className="flex items-center gap-2 text-sm">
                <Thumb photo={p} size={32} />
                <span className="flex-1 truncate">{p.caption || p.fileName}</span>
                <button type="button" className={btn} onClick={() => setRemoveIds((r) => [...r, p.id])}>
                  Remove
                </button>
              </li>
            ))}
            {newPhotos.map((p, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className="w-40 truncate">{p.file.name}</span>
                <input
                  className={`${input} flex-1`}
                  placeholder="Caption"
                  aria-label={`Caption for ${p.file.name}`}
                  value={p.caption}
                  onChange={(e) =>
                    setNewPhotos((ps) => ps.map((q, j) => (j === i ? { ...q, caption: e.target.value } : q)))
                  }
                />
                <button
                  type="button"
                  className={btn}
                  onClick={() => setNewPhotos((ps) => ps.filter((_, j) => j !== i))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.includeInEstimate}
          onChange={(e) => set('includeInEstimate', e.target.checked)}
        />
        Include in estimate
      </label>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={btn} disabled={saving}>
          Save
        </button>
        <button type="button" className={btn} onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** The observation form as a modal. Never shows a reference position. */
export function ObservationDialog() {
  const form = useUi((s) => s.form);
  const setForm = useUi((s) => s.setForm);
  const editId = form.mode === 'edit' ? form.id : undefined;
  const editing = useLiveQuery(() => (editId ? db.observations.get(editId) : undefined), [editId]);

  useEffect(() => {
    if (form.mode === 'closed') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setForm({ mode: 'closed' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [form.mode, setForm]);

  if (form.mode === 'closed') return null;
  if (editId && !editing) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-auto bg-bg/80 p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editing ? 'Edit observation' : 'New observation'}
        className="w-full max-w-3xl rounded border border-border bg-panel p-4"
      >
        <FormBody
          key={editId ?? 'new'}
          editing={editing}
          initialObjectId={form.mode === 'new' ? form.objectId : undefined}
          prefill={form.mode === 'new' ? form.prefill : undefined}
        />
      </div>
    </div>
  );
}
