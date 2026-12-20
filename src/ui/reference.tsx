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
import { db, type Observation, type Site, type SkyObject } from '../db/db';
import { linkObject, unlinkObject } from '../db/observations';
import { noradKey, noradOf } from '../db/orbits';
import { alpha5ToNumber } from 'satellite.js';
import { useCatalogue } from '../data/catalogue';
import { formatDec, formatRa } from '../lib/format';
import {
  kindsForClass,
  refLabel,
  refPosition,
  searchCatalogue,
  type Catalogue,
  type RefEntry,
} from '../lib/reference';
import { convergence, type SiteMap } from '../lib/reveal';
import { usePalette } from '../scene/palette';
import { useUi } from '../state/ui';
import { btn, input } from './styles';

export function useSiteMap(): SiteMap | undefined {
  const sites = useLiveQuery(() => db.sites.toArray(), []);
  return useMemo(() => (sites ? new Map(sites.map((s: Site) => [s.id, s])) : undefined), [sites]);
}

/** The linked reference entry for an object, or null (also while the catalogue loads). */
export function linkedRef(cat: Catalogue | null, obj: Pick<SkyObject, 'refKey'>): RefEntry | null {
  return (obj.refKey && cat?.byKey.get(obj.refKey)) || null;
}

/** Search results: names and IDs only, unless Planning mode is on. */
export function RefResult({ entry }: { entry: RefEntry }) {
  const planning = useUi((s) => s.planning);
  let pos: string | null = null;
  if (planning) {
    const p = refPosition(entry, new Date());
    pos = `${formatRa(p.ra)} ${formatDec(p.dec)}`;
  }
  return (
    <span className="flex flex-col">
      <span>{refLabel(entry)}</span>
      {pos && <span className="font-mono text-xs text-muted">{pos}</span>}
    </span>
  );
}

/** Link an object to a reference by searching name or ID. */
function LinkPicker({ obj, onDone }: { obj: SkyObject; onDone: () => void }) {
  const cat = useCatalogue();
  const [q, setQ] = useState('');
  const hits = cat ? searchCatalogue(cat, q, { kinds: kindsForClass(obj.cls), limit: 8 }) : [];
  return (
    <div className="flex flex-col gap-1" role="group" aria-label="Link reference">
      <div className="flex gap-2">
        <input
          className={`${input} w-56`}
          aria-label="Reference search"
          placeholder={obj.cls === 'moving' ? 'Jupiter, Moon…' : 'M31, Vega, HIP 91262…'}
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button className={btn} onClick={onDone}>
          Cancel
        </button>
      </div>
      {!cat && <p className="text-sm text-muted">Loading catalogue…</p>}
      {cat && q.trim() && hits.length === 0 && <p className="text-sm text-muted">No match</p>}
      {cat && hits.length > 0 && (
        <ul className="flex flex-col text-sm" aria-label="Reference results">
          {hits.map((h) => (
            <li key={h.key}>
              <button
                className="w-full rounded px-1 py-0.5 text-left hover:bg-accent/15"
                onClick={() => {
                  void linkObject(obj.id, h.key);
                  onDone();
                }}
              >
                <RefResult entry={h} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** NORAD number typed by the user ("25544", "NORAD 25544", or Alpha-5 such as "A0001"), or null. */
export function parseNorad(q: string): number | null {
  const t = q.trim().replace(/^norad\s*/i, '');
  if (!/^[A-HJ-NP-Z0-9]\d{0,4}$/i.test(t)) return null;
  const n = alpha5ToNumber(t.toUpperCase().padStart(5, '0'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Satellites link to a NORAD catalogue number; their reference orbits are the TLEs pasted on them. */
function NoradHeader({ obj }: { obj: SkyObject }) {
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const n = noradOf(obj.refKey);
  const typed = parseNorad(q);
  return (
    <div className="flex flex-col gap-1 text-sm" data-testid="reference-header">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted">Reference:</span>
        {n !== null ? (
          <span data-testid="reference-name">NORAD {n}</span>
        ) : (
          <span className="text-muted">Not linked</span>
        )}
        {n !== null ? (
          <button className={btn} onClick={() => void unlinkObject(obj.id)}>
            Unlink
          </button>
        ) : (
          !picking && (
            <button className={btn} onClick={() => setPicking(true)}>
              Link reference
            </button>
          )
        )}
      </div>
      {picking && n === null && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Link reference">
          <input
            className={`${input} w-40`}
            aria-label="NORAD number"
            placeholder="25544"
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button
            className={btn}
            disabled={typed === null}
            onClick={() => {
              if (typed === null) return;
              void linkObject(obj.id, noradKey(typed));
              setPicking(false);
            }}
          >
            {typed === null ? 'Link' : `Link NORAD ${typed}`}
          </button>
          <button className={btn} onClick={() => setPicking(false)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Reference line in the object panel header. Reference coordinates are shown only once the object
 * has at least one observation, or in Planning mode.
 */
export function ReferenceHeader({ obj, observations }: { obj: SkyObject; observations: Observation[] }) {
  if (obj.cls === 'satellite') return <NoradHeader obj={obj} />;
  return <CatalogueHeader obj={obj} observations={observations} />;
}

function CatalogueHeader({ obj, observations }: { obj: SkyObject; observations: Observation[] }) {
  const cat = useCatalogue();
  const sites = useSiteMap();
  const planning = useUi((s) => s.planning);
  const [picking, setPicking] = useState(false);
  const kinds = kindsForClass(obj.cls);
  const ref = linkedRef(cat, obj);
  const canShow = observations.length > 0 || planning;

  let coords: string | null = null;
  if (ref && canShow) {
    const latest = observations.reduce<Observation | null>((a, b) => (!a || b.time > a.time ? b : a), null);
    const at = latest ? new Date(latest.time) : new Date();
    const p = refPosition(ref, at, latest ? sites?.get(latest.siteId) : null);
    coords = `${formatRa(p.ra)} ${formatDec(p.dec)}`;
  }

  if (kinds.length === 0 && !obj.refKey) return null;
  return (
    <div className="flex flex-col gap-1 text-sm" data-testid="reference-header">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted">Reference:</span>
        {obj.refKey ? (
          <span data-testid="reference-name">{ref ? refLabel(ref) : obj.refKey.replace(/^\w+:/, '')}</span>
        ) : (
          <span className="text-muted">Not linked</span>
        )}
        {coords && (
          <span className="font-mono text-muted" data-testid="reference-coords" title="J2000">
            {coords}
          </span>
        )}
        {obj.refKey ? (
          <button className={btn} onClick={() => void unlinkObject(obj.id)}>
            Unlink
          </button>
        ) : (
          !picking &&
          kinds.length > 0 && (
            <button className={btn} onClick={() => setPicking(true)}>
              Link reference
            </button>
          )
        )}
      </div>
      {picking && !obj.refKey && <LinkPicker obj={obj} onDone={() => setPicking(false)} />}
    </div>
  );
}

const fmtArcmin = (v: number) => (v < 1 ? `${(v * 60).toFixed(1)}″` : `${v.toFixed(2)}′`);

/** Convergence chart (Fixed, linked): running-estimate error and each observation's own error. */
export function ConvergenceChart({ ref, observations }: { ref: RefEntry; observations: Observation[] }) {
  const sites = useSiteMap();
  const palette = usePalette();
  const data = useMemo(
    () => (sites ? convergence(ref, observations, sites) : []),
    [ref, observations, sites],
  );
  if (data.length === 0) return null;
  const axis = { stroke: palette.muted, tick: { fill: palette.muted, fontSize: 11 } };
  return (
    <section aria-label="Convergence" className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
        Convergence <span className="normal-case">(error vs number of observations)</span>
      </h3>
      <div className="h-48 w-full" data-testid="convergence-chart">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={palette.border} />
            <XAxis dataKey="n" type="number" domain={[1, 'dataMax']} allowDecimals={false} {...axis} />
            <YAxis {...axis} tickFormatter={fmtArcmin} width={56} />
            <Tooltip
              formatter={(v) => fmtArcmin(Number(v))}
              contentStyle={{ background: 'var(--panel)', border: '1px solid var(--border)' }}
              labelStyle={{ color: 'var(--text)' }}
              itemStyle={{ color: 'var(--text)' }}
            />
            <Legend verticalAlign="top" wrapperStyle={{ color: palette.muted, fontSize: 12 }} />
            <Line
              dataKey="estimateError"
              name="Estimate error"
              stroke={palette.estimate}
              dot={false}
              isAnimationActive={false}
            />
            <Scatter
              dataKey="observationError"
              name="Observation error"
              fill={palette.obs}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
