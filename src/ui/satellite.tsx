import { Fragment, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  db,
  ORBIT_METHODS,
  SAT_STATES,
  type OrbitSolution,
  type SatState,
  type SkyObject,
  type Tle,
} from '../db/db';
import { addTle, deleteOrbit, deleteTle, setStatus } from '../db/orbits';
import { formatLocal } from '../lib/format';
import { formatDuration, stateToElements } from '../lib/orbit';
import {
  checkSolution,
  evolutionSummary,
  solutionSeries,
  tleSeries,
  type EvolutionPoint,
  type SolutionCheck,
} from '../lib/satellite';
import { TLE_GAP_WARN_DAYS } from '../lib/tle';
import { usePalette } from '../scene/palette';
import { useClock } from '../state/clock';
import { useUi } from '../state/ui';
import { btn, input } from './styles';
import { DownlinksTab, QsosTab } from './radio';

export const fmtEpoch = (iso: string) => `${iso.slice(0, 23).replace('T', ' ')} UTC`;
const fmtDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const signed = (v: number, digits: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`;

export function orbitMethodLabel(o: Pick<OrbitSolution, 'method' | 'methodOther'>): string {
  if (o.method === 'other') return o.methodOther || 'Other';
  return ORBIT_METHODS.find((m) => m.value === o.method)?.label ?? o.method;
}

export const statusLabel = (s: SatState) => SAT_STATES.find((x) => x.value === s)?.label ?? s;

export function EpochTime({ iso }: { iso: string }) {
  return (
    <span className="font-mono whitespace-nowrap" title={formatLocal(new Date(iso))}>
      {fmtEpoch(iso)}
    </span>
  );
}

/** Stable test id for a row label: "|Δr|" → "dr", "Δω" → "dargp", "Perigee altitude" → "perigeealtitude". */
const slug = (k: string) =>
  k
    .replace('ω', 'argp')
    .replace('ν', 'nu')
    .replace(/\|Δ(\w)\|/, 'd$1')
    .replace('Δ', 'd')
    .replace(/[^A-Za-z]/g, '')
    .toLowerCase();

function Rows({ rows, testPrefix }: { rows: [string, string][]; testPrefix: string }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
      {rows.map(([k, v]) => (
        <Fragment key={k}>
          <dt className="text-muted">{k}</dt>
          <dd className="font-mono" data-testid={`${testPrefix}-${slug(k)}`}>
            {v}
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** Classical elements of a J2000 state (SPEC §8.2). */
export function ElementsList({ sol }: { sol: Pick<OrbitSolution, 'r' | 'v'> }) {
  const el = stateToElements(sol.r, sol.v);
  const closed = el.e < 1;
  const rows: [string, string][] = [
    ['a', `${el.a.toFixed(3)} km`],
    ['e', el.e.toFixed(6)],
    ['i', `${el.i.toFixed(4)}°`],
    ['RAAN', `${el.raan.toFixed(4)}°`],
    ['ω', `${el.argp.toFixed(4)}°`],
    ['ν', `${el.nu.toFixed(4)}°`],
    ['Period', closed ? `${(el.period / 60).toFixed(3)} min` : '—'],
    ['Perigee altitude', `${el.perigeeAlt.toFixed(3)} km`],
    ['Apogee altitude', closed ? `${el.apogeeAlt.toFixed(3)} km` : '—'],
  ];
  return (
    <section aria-label="Elements" className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Elements at epoch (J2000)</h3>
      <Rows rows={rows} testPrefix="el" />
    </section>
  );
}

/** Comparison with the reference orbit at the solution epoch only (SPEC §8.4). */
export function ComparisonList({ check }: { check: SolutionCheck }) {
  let body: React.ReactNode;
  if (check.kind === 'none') body = <p className="text-sm text-muted">No reference orbit available.</p>;
  else if (check.kind === 'failed')
    body = <p className="text-sm text-muted">SGP4 could not propagate the nearest TLE to this epoch.</p>;
  else {
    const c = check.cmp;
    const rows: [string, string][] = [
      ['|Δr|', `${c.dr.toFixed(3)} km`],
      ['|Δv|', `${c.dv.toFixed(2)} m/s`],
      ['Radial', `${signed(c.radial, 3)} km`],
      ['In-track', `${signed(c.inTrack, 3)} km`],
      ['Cross-track', `${signed(c.crossTrack, 3)} km`],
      ['Δa', `${signed(c.da, 3)} km`],
      ['Δe', signed(c.de, 6)],
      ['Δi', `${signed(c.di, 4)}°`],
      ['ΔRAAN', `${signed(c.draan, 4)}°`],
      ['Δω', `${signed(c.dargp, 4)}°`],
      ['Δperiod', `${signed(c.dperiod, 3)} s`],
    ];
    body = <Rows rows={rows} testPrefix="cmp" />;
  }
  return (
    <section aria-label="Comparison" className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">vs reference at epoch</h3>
      {check.kind !== 'none' && (
        <p className="text-sm text-muted">
          TLE epoch <EpochTime iso={check.tle.epoch} /> ({check.gapDays.toFixed(2)} days away)
        </p>
      )}
      {check.kind === 'ok' && check.warn && (
        <p className="text-sm text-outlier" data-testid="tle-gap-warning">
          ⚠ The nearest TLE is more than {TLE_GAP_WARN_DAYS} days from the epoch.
        </p>
      )}
      {body}
    </section>
  );
}

function useTles(objectId: string | undefined) {
  return useLiveQuery(
    () => (objectId ? db.tles.where('objectId').equals(objectId).toArray() : []),
    [objectId],
  );
}

/** Shown after saving an orbit solution: its elements and the comparison at epoch. */
export function OrbitRevealCard() {
  const id = useUi((s) => s.orbitRevealId);
  const setOrbitReveal = useUi((s) => s.setOrbitReveal);
  const sol = useLiveQuery(() => (id ? db.orbits.get(id) : undefined), [id]);
  const obj = useLiveQuery(() => (sol ? db.objects.get(sol.objectId) : undefined), [sol?.objectId]);
  const tles = useTles(sol?.objectId);
  if (!id || !sol || !obj || !tles) return null;
  return (
    <div
      role="dialog"
      aria-label="Orbit result"
      className="fixed right-4 bottom-4 z-30 flex max-h-[80vh] w-[24rem] flex-col gap-3 overflow-auto rounded border border-border bg-panel p-3 text-sm"
    >
      <h2 className="font-semibold">
        {obj.name}, valid at <EpochTime iso={sol.epoch} />
      </h2>
      <ElementsList sol={sol} />
      <ComparisonList check={checkSolution(sol, tles)} />
      {sol.loggedInPlanningMode && <p className="text-muted">Not counted in skill stats (Planning mode).</p>}
      <button className={btn} onClick={() => setOrbitReveal(null)}>
        Close
      </button>
    </div>
  );
}

/** Status (Active / Decayed / Lost / Unknown + date + note), set by the user. */
export function StatusEditor({ obj }: { obj: SkyObject }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(obj.status);
  const s = obj.status;
  if (!editing)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="sat-status">
        <span className="text-muted">Status:</span>
        <span>{statusLabel(s.state)}</span>
        {s.date && <span className="font-mono">{s.date}</span>}
        {s.note && <span className="text-muted">{s.note}</span>}
        <button
          className={btn}
          onClick={() => {
            setDraft(obj.status);
            setEditing(true);
          }}
        >
          Set status
        </button>
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Status">
      <select
        className={input}
        aria-label="Status"
        value={draft.state}
        onChange={(e) => setDraft({ ...draft, state: e.target.value as SatState })}
      >
        {SAT_STATES.map((x) => (
          <option key={x.value} value={x.value}>
            {x.label}
          </option>
        ))}
      </select>
      <input
        type="date"
        className={input}
        aria-label="Status date"
        value={draft.date}
        onChange={(e) => setDraft({ ...draft, date: e.target.value })}
      />
      <input
        className={`${input} w-48`}
        aria-label="Status note"
        placeholder="Note"
        value={draft.note}
        onChange={(e) => setDraft({ ...draft, note: e.target.value })}
      />
      <button
        className={btn}
        onClick={() => {
          void setStatus(obj.id, { ...draft, note: draft.note.trim() });
          setEditing(false);
        }}
      >
        Save status
      </button>
      <button className={btn} onClick={() => setEditing(false)}>
        Cancel
      </button>
    </div>
  );
}

function ConfirmDelete({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button className={btn} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  return (
    <>
      <button className={`${btn} text-danger`} onClick={onConfirm}>
        Confirm delete
      </button>
      <button className={btn} onClick={() => setAsking(false)}>
        Keep
      </button>
    </>
  );
}

function useSnap() {
  const setTime = useClock((s) => s.setTime);
  const setPlaying = useClock((s) => s.setPlaying);
  const selectOrbit = useUi((s) => s.selectOrbit);
  return (sol: OrbitSolution) => {
    setPlaying(false);
    setTime(Date.parse(sol.epoch));
    selectOrbit(sol.objectId, sol.id);
  };
}

/** Orbits tab: solutions with epoch, method, |Δr| and snap-to-epoch. */
export function OrbitsTab({ obj, orbits, tles }: { obj: SkyObject; orbits: OrbitSolution[]; tles: Tle[] }) {
  const setOrbitForm = useUi((s) => s.setOrbitForm);
  const selectedOrbitId = useUi((s) => s.selectedOrbitId);
  const selectOrbit = useUi((s) => s.selectOrbit);
  const snap = useSnap();
  const [expanded, setExpanded] = useState<string | null>(null);
  const sorted = [...orbits].sort((a, b) => b.epoch.localeCompare(a.epoch));
  const observations = useLiveQuery(
    () => db.observations.where('objectId').equals(obj.id).toArray(),
    [obj.id],
  );
  return (
    <section aria-label="Orbits" className="flex flex-col gap-2">
      <div>
        <button className={btn} onClick={() => setOrbitForm({ mode: 'new', objectId: obj.id })}>
          New orbit solution
        </button>
      </div>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted">No orbit solutions.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="pr-2 font-normal">Epoch (UTC)</th>
              <th className="pr-2 font-normal">Method</th>
              <th className="pr-2 font-normal">|Δr|</th>
              <th className="font-normal" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => {
              const check = checkSolution(s, tles);
              const open = expanded === s.id;
              const used = (observations ?? []).filter((o) => s.observationIds.includes(o.id));
              return (
                <Fragment key={s.id}>
                  <tr
                    className={`border-t border-border ${selectedOrbitId === s.id ? 'bg-accent/15' : ''}`}
                    data-testid="orbit-row"
                  >
                    <td className="py-1 pr-2">
                      <button
                        className="text-left hover:text-accent"
                        title="Select and set the scene clock to this epoch"
                        onClick={() => snap(s)}
                      >
                        <EpochTime iso={s.epoch} />
                      </button>
                    </td>
                    <td className="pr-2">{orbitMethodLabel(s)}</td>
                    <td className="pr-2 font-mono whitespace-nowrap" data-testid="orbit-dr">
                      {check.kind === 'ok' ? `${check.cmp.dr.toFixed(3)} km` : '—'}
                    </td>
                    <td className="flex gap-1 py-1">
                      <button className={btn} onClick={() => snap(s)}>
                        Snap to epoch
                      </button>
                      <button
                        className={btn}
                        aria-expanded={open}
                        onClick={() => {
                          setExpanded(open ? null : s.id);
                          if (!open) selectOrbit(obj.id, s.id);
                        }}
                      >
                        {open ? 'Less' : 'More'}
                      </button>
                    </td>
                  </tr>
                  {open && (
                    <tr>
                      <td colSpan={4}>
                        <div className="flex flex-col gap-3 p-2">
                          <p className="text-sm">
                            <span className="text-muted">Entered ({s.frame}): </span>
                            <span className="font-mono">{s.input.join(' ')}</span>
                          </p>
                          <ElementsList sol={s} />
                          <ComparisonList check={check} />
                          {used.length > 0 && (
                            <p className="text-sm">
                              <span className="text-muted">Observations used: </span>
                              {used.map((o) => fmtEpoch(o.time)).join(', ')}
                            </p>
                          )}
                          {s.notes && <p className="text-sm whitespace-pre-wrap">{s.notes}</p>}
                          {s.loggedInPlanningMode && (
                            <p className="text-sm text-muted">Logged in Planning mode.</p>
                          )}
                          <div>
                            <ConfirmDelete label="Delete solution" onConfirm={() => void deleteOrbit(s.id)} />
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Reference tab: paste and list TLEs. */
export function ReferenceTab({ obj, tles }: { obj: SkyObject; tles: Tle[] }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sorted = [...tles].sort((a, b) => b.epoch.localeCompare(a.epoch));
  return (
    <section aria-label="Reference" className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Paste a TLE (two lines, optional name line)
        <textarea
          className={`${input} h-20 font-mono whitespace-pre`}
          aria-label="TLE"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="flex items-center gap-2">
        <button
          className={btn}
          onClick={() => {
            addTle(obj.id, text).then(
              () => {
                setText('');
                setError(null);
              },
              (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
            );
          }}
        >
          Add TLE
        </button>
        {error && (
          <span role="alert" className="text-sm text-danger">
            {error}
          </span>
        )}
      </div>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted">No TLEs stored.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Stored TLEs">
          {sorted.map((t) => (
            <li
              key={t.id}
              className="flex flex-col gap-1 border-t border-border pt-1 text-sm"
              data-testid="tle-row"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span>{t.name || `NORAD ${t.norad}`}</span>
                <span className="text-muted">Epoch</span>
                <EpochTime iso={t.epoch} />
                <span className="ml-auto">
                  <ConfirmDelete label="Delete TLE" onConfirm={() => void deleteTle(t.id)} />
                </span>
              </div>
              <pre className="overflow-x-auto font-mono text-xs text-muted">
                {t.line1}
                {'\n'}
                {t.line2}
              </pre>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const EVOLUTION_CHARTS: { key: keyof Omit<EvolutionPoint, 't'>; title: string; unit: string }[] = [
  { key: 'perigeeAlt', title: 'Perigee altitude', unit: 'km' },
  { key: 'apogeeAlt', title: 'Apogee altitude', unit: 'km' },
  { key: 'i', title: 'Inclination', unit: '°' },
  { key: 'raan', title: 'RAAN', unit: '°' },
];

function EvolutionChart({
  sols,
  tles,
  k,
  title,
  unit,
}: {
  sols: EvolutionPoint[];
  tles: EvolutionPoint[];
  k: keyof Omit<EvolutionPoint, 't'>;
  title: string;
  unit: string;
}) {
  const palette = usePalette();
  const axis = { stroke: palette.muted, tick: { fill: palette.muted, fontSize: 11 } };
  const all = [...sols, ...tles].map((p) => p[k]).filter(Number.isFinite);
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = (hi - lo) * 0.1 || Math.max(Math.abs(hi) * 0.001, 0.01);
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-xs text-muted">
        {title} ({unit})
      </h4>
      <div className="h-40 w-full" data-testid={`evolution-${k}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart margin={{ top: 4, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={palette.border} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={fmtDate}
              {...axis}
            />
            <YAxis
              type="number"
              domain={[lo - pad, hi + pad]}
              tickFormatter={(v: number) => v.toFixed(unit === 'km' ? 0 : 2)}
              width={56}
              {...axis}
            />
            <Tooltip
              labelFormatter={(v) => fmtDate(Number(v))}
              formatter={(v) => `${Number(v).toFixed(3)} ${unit}`}
              contentStyle={{ background: 'var(--panel)', border: '1px solid var(--border)' }}
              labelStyle={{ color: 'var(--text)' }}
              itemStyle={{ color: 'var(--text)' }}
            />
            <Legend wrapperStyle={{ color: palette.muted, fontSize: 12 }} />
            {tles.length > 0 && (
              <Line
                data={tles}
                dataKey={k}
                name="TLE"
                stroke={palette.ref}
                strokeDasharray="4 3"
                dot={false}
                isAnimationActive={false}
              />
            )}
            <Scatter
              data={sols}
              dataKey={k}
              name="My solutions"
              fill={palette.orbit}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Evolution tab (SPEC §8.7): charts, epoch slider for the globe, and a first-vs-latest summary. */
export function EvolutionTab({ orbits, tles }: { orbits: OrbitSolution[]; tles: Tle[] }) {
  const selectedOrbitId = useUi((s) => s.selectedOrbitId);
  const sorted = useMemo(() => [...orbits].sort((a, b) => a.epoch.localeCompare(b.epoch)), [orbits]);
  const sols = useMemo(() => solutionSeries(sorted), [sorted]);
  const tlePts = useMemo(() => tleSeries(tles), [tles]);
  const summary = useMemo(() => evolutionSummary(sorted), [sorted]);
  const snap = useSnap();
  if (sorted.length < 2)
    return <p className="text-sm text-muted">The evolution view needs two or more orbit solutions.</p>;
  const current = sorted.find((s) => s.id === selectedOrbitId) ?? sorted[sorted.length - 1];
  const rows: [string, string][] = summary
    ? [
        ['First', fmtEpoch(summary.first.epoch)],
        ['Latest', fmtEpoch(summary.latest.epoch)],
        ['Elapsed', formatDuration(summary.elapsedSeconds).replace(/^\+/, '')],
        ['Δ perigee altitude', `${signed(summary.dPerigeeAlt, 3)} km`],
        ['Δ apogee altitude', `${signed(summary.dApogeeAlt, 3)} km`],
        ['Δi', `${signed(summary.di, 4)}°`],
        ['ΔRAAN', `${signed(summary.draan, 4)}°`],
        ['Mean altitude change', `${signed(summary.meanAltPerDay, 3)} km/day`],
      ]
    : [];
  return (
    <section aria-label="Evolution" className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Epoch slider (highlights one solution on the globe)
        <input
          type="range"
          min={0}
          max={sorted.length - 1}
          step={1}
          aria-label="Epoch slider"
          value={sorted.indexOf(current)}
          onChange={(e) => {
            snap(sorted[Number(e.target.value)]);
          }}
        />
        <span className="font-mono text-sm text-text" data-testid="evolution-epoch">
          {fmtEpoch(current.epoch)}
        </span>
      </label>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {EVOLUTION_CHARTS.map((c) => (
          <EvolutionChart key={c.key} sols={sols} tles={tlePts} k={c.key} title={c.title} unit={c.unit} />
        ))}
      </div>
      <section aria-label="Summary" className="flex flex-col gap-1">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">First vs latest</h3>
        <Rows rows={rows} testPrefix="evo" />
      </section>
    </section>
  );
}

export type SatTab = 'observations' | 'orbits' | 'evolution' | 'downlinks' | 'qsos' | 'reference';

const TABS: { key: SatTab; label: string; enabled: boolean }[] = [
  { key: 'observations', label: 'Observations', enabled: true },
  { key: 'orbits', label: 'Orbits', enabled: true },
  { key: 'evolution', label: 'Evolution', enabled: true },
  { key: 'downlinks', label: 'Downlinks', enabled: true },
  { key: 'qsos', label: 'QSOs', enabled: true },
  { key: 'reference', label: 'Reference', enabled: true },
];

/** Satellite panel tabs (SPEC §8.6). */
export function SatelliteTabs({ obj, observations }: { obj: SkyObject; observations: React.ReactNode }) {
  const [tab, setTab] = useState<SatTab>('observations');
  const setEvolution = useUi((s) => s.setEvolution);
  const orbits = useLiveQuery(() => db.orbits.where('objectId').equals(obj.id).toArray(), [obj.id]);
  const tles = useTles(obj.id);
  const downlinks = useLiveQuery(() => db.downlinks.where('objectId').equals(obj.id).count(), [obj.id]);
  const qsos = useLiveQuery(() => db.contacts.where('satId').equals(obj.id).count(), [obj.id]);
  const choose = (t: SatTab) => {
    setTab(t);
    setEvolution(t === 'evolution' ? { objectId: obj.id } : null);
  };
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label="Satellite" className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            disabled={!t.enabled}
            className="rounded-t px-2 py-0.5 text-sm aria-selected:bg-accent aria-selected:text-accent-text disabled:text-muted disabled:opacity-60"
            onClick={() => choose(t.key)}
          >
            {t.label}
            {t.key === 'orbits' && orbits ? ` (${orbits.length})` : ''}
            {t.key === 'reference' && tles ? ` (${tles.length})` : ''}
            {t.key === 'downlinks' && downlinks !== undefined ? ` (${downlinks})` : ''}
            {t.key === 'qsos' && qsos !== undefined ? ` (${qsos})` : ''}
          </button>
        ))}
      </div>
      {tab === 'observations' && observations}
      {tab === 'orbits' && orbits && tles && <OrbitsTab obj={obj} orbits={orbits} tles={tles} />}
      {tab === 'evolution' && orbits && tles && <EvolutionTab orbits={orbits} tles={tles} />}
      {tab === 'reference' && tles && <ReferenceTab obj={obj} tles={tles} />}
      {tab === 'downlinks' && <DownlinksTab objectId={obj.id} />}
      {tab === 'qsos' && <QsosTab objectId={obj.id} />}
    </div>
  );
}
