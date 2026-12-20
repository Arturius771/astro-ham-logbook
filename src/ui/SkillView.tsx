import { useMemo, useState } from 'react';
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
import { db, METHODS, type Method, type ObjectClass } from '../db/db';
import { useCatalogue } from '../data/catalogue';
import { formatSeparation } from '../lib/angles';
import {
  calibration,
  median,
  monthMedians,
  rollingMedian,
  skillPoints,
  type SkillPoint,
} from '../lib/reveal';
import { usePalette } from '../scene/palette';
import { satelliteSkillPoints, type SatSkillPoint } from '../lib/satellite';
import { methodLabel } from './ObjectPanel';
import { useSiteMap } from './reference';
import { input } from './styles';

/** Errors below this (arcminutes) are drawn at it, so the log scale has a floor. */
const LOG_FLOOR = 0.01;
/** Same for satellite |Δr|, km. */
const SAT_LOG_FLOOR = 0.001;

const CLASSES: { value: ObjectClass; label: string }[] = [
  { value: 'fixed', label: 'Fixed' },
  { value: 'moving', label: 'Moving' },
];

const fmtArcmin = (v: number) => formatSeparation(v / 60);
const fmtDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 rounded border border-border p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  );
}

function ErrorOverTime({ points }: { points: SkillPoint[] }) {
  const palette = usePalette();
  const data = useMemo(() => {
    const errs = points.map((p) => Math.max(LOG_FLOOR, p.error * 60));
    const med = rollingMedian(errs);
    const lo = Math.min(...errs, ...med);
    const hi = Math.max(...errs, ...med);
    return {
      rows: points.map((p, i) => ({ t: Date.parse(p.time), error: errs[i], median: med[i] })),
      domain: [lo / 1.5, hi * 1.5] as [number, number],
    };
  }, [points]);
  const axis = { stroke: palette.muted, tick: { fill: palette.muted, fontSize: 11 } };
  return (
    <div className="h-64 w-full" data-testid="error-chart">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data.rows} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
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
            scale="log"
            domain={data.domain}
            tickFormatter={fmtArcmin}
            width={64}
            {...axis}
          />
          <Tooltip
            labelFormatter={(v) => fmtDate(Number(v))}
            formatter={(v) => fmtArcmin(Number(v))}
            contentStyle={{ background: 'var(--panel)', border: '1px solid var(--border)' }}
            labelStyle={{ color: 'var(--text)' }}
            itemStyle={{ color: 'var(--text)' }}
          />
          <Legend wrapperStyle={{ color: palette.muted, fontSize: 12 }} />
          <Scatter dataKey="error" name="Error" fill={palette.obs} isAnimationActive={false} />
          <Line
            dataKey="median"
            name="Rolling median (10)"
            stroke={palette.estimate}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** |Δr| at epoch over time for orbit solutions with a reference (SPEC §7.3, §8.4). */
function SatelliteChart({ points }: { points: SatSkillPoint[] }) {
  const palette = usePalette();
  const data = useMemo(() => {
    const rows = points.map((p) => ({ t: Date.parse(p.epoch), dr: Math.max(SAT_LOG_FLOOR, p.dr) }));
    const v = rows.map((r) => r.dr);
    return { rows, domain: [Math.min(...v) / 1.5, Math.max(...v) * 1.5] as [number, number] };
  }, [points]);
  const axis = { stroke: palette.muted, tick: { fill: palette.muted, fontSize: 11 } };
  return (
    <div className="h-56 w-full" data-testid="satellite-chart">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data.rows} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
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
            scale="log"
            domain={data.domain}
            tickFormatter={(v: number) => `${v < 1 ? v.toFixed(2) : v.toFixed(0)} km`}
            width={64}
            {...axis}
          />
          <Tooltip
            labelFormatter={(v) => fmtDate(Number(v))}
            formatter={(v) => `${Number(v).toFixed(3)} km`}
            contentStyle={{ background: 'var(--panel)', border: '1px solid var(--border)' }}
            labelStyle={{ color: 'var(--text)' }}
            itemStyle={{ color: 'var(--text)' }}
          />
          <Scatter dataKey="dr" name="|Δr| at epoch" fill={palette.orbit} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function ByMethod({ points }: { points: SkillPoint[] }) {
  const now = new Date();
  const rows = METHODS.map((m) => {
    const ps = points.filter((p) => p.method === m.value);
    return { m, n: ps.length, med: median(ps.map((p) => p.error)), ...monthMedians(ps, now) };
  }).filter((r) => r.n > 0);
  const cell = (v: number | null) => (v === null ? '—' : formatSeparation(v));
  return (
    <table className="text-left text-sm">
      <thead className="text-xs text-muted">
        <tr>
          <th className="pr-4 font-normal">Method</th>
          <th className="pr-4 font-normal">Count</th>
          <th className="pr-4 font-normal">Median error</th>
          <th className="pr-4 font-normal">This month</th>
          <th className="pr-4 font-normal">Last month</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.m.value} className="border-t border-border" data-testid="method-row">
            <td className="py-1 pr-4">{methodLabel({ method: r.m.value, methodOther: '' })}</td>
            <td className="pr-4 font-mono">{r.n}</td>
            <td className="pr-4 font-mono">{cell(r.med)}</td>
            <td className="pr-4 font-mono">{cell(r.thisMonth)}</td>
            <td className="pr-4 font-mono">{cell(r.lastMonth)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Skill dashboard (SPEC §7.3). Counts only observations of linked objects, excluding ones edited
 * after reveal or logged in Planning mode.
 */
export function SkillView() {
  const cat = useCatalogue();
  const sites = useSiteMap();
  const objects = useLiveQuery(() => db.objects.toArray(), []);
  const observations = useLiveQuery(() => db.observations.toArray(), []);
  const [method, setMethod] = useState<Method | ''>('');
  const [cls, setCls] = useState<ObjectClass | ''>('');

  const all = useMemo(
    () => (cat && sites && objects && observations ? skillPoints(objects, observations, cat, sites) : null),
    [cat, sites, objects, observations],
  );
  const filtered = (all ?? []).filter((p) => (!method || p.method === method) && (!cls || p.cls === cls));
  const cal = calibration(all ?? []);
  const orbits = useLiveQuery(() => db.orbits.toArray(), []);
  const tles = useLiveQuery(() => db.tles.toArray(), []);
  const sat = useMemo(() => (orbits && tles ? satelliteSkillPoints(orbits, tles) : []), [orbits, tles]);
  const satSection = sat.length > 0 && (
    <Section title="Satellites">
      <p className="text-sm text-muted">
        |Δr| at epoch, {sat.length} {sat.length === 1 ? 'solution' : 'solutions'}. Planning-mode entries
        excluded.
      </p>
      <SatelliteChart points={sat} />
    </Section>
  );

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4">
      <h2 className="text-lg font-semibold">Skill</h2>
      {!all ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : all.length === 0 ? (
        <>
          <p className="text-sm text-muted">
            No counted observations yet. Only observations of linked objects count, and not ones logged in
            Planning mode or edited after the reveal.
          </p>
          {satSection}
        </>
      ) : (
        <>
          <Section title="Error over time">
            <div className="flex flex-wrap gap-3">
              <select
                className={input}
                aria-label="Method filter"
                value={method}
                onChange={(e) => setMethod(e.target.value as Method | '')}
              >
                <option value="">All methods</option>
                {METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                className={input}
                aria-label="Class filter"
                value={cls}
                onChange={(e) => setCls(e.target.value as ObjectClass | '')}
              >
                <option value="">All classes</option>
                {CLASSES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <span className="self-center text-sm text-muted">{filtered.length} observations</span>
            </div>
            {filtered.length > 0 ? (
              <ErrorOverTime points={filtered} />
            ) : (
              <p className="text-sm text-muted">No observations match.</p>
            )}
          </Section>
          <Section title="By method">
            <ByMethod points={all} />
          </Section>
          {cal && (
            <Section title="Calibration">
              <p className="text-sm" data-testid="calibration">
                <span className="font-mono">{Math.round(cal.share * 100)}%</span> of {cal.n} within the stated
                uncertainty (target ≈ 68%): <strong>{cal.label}</strong>
              </p>
            </Section>
          )}
          {satSection}
        </>
      )}
    </main>
  );
}
