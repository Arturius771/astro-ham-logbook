import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, OBJECT_CLASSES, type ObjectClass, type Observation } from '../db/db';
import { formatLocal, formatUtc } from '../lib/format';
import { useUi } from '../state/ui';
import { classLabel, ObjectPanel } from './ObjectPanel';
import { btn, input } from './styles';
import { useCatalogue } from '../data/catalogue';
import { formatSeparation } from '../lib/angles';
import { objectStats } from '../lib/objectStats';
import { refLabel } from '../lib/reference';
import { estimateError } from '../lib/reveal';
import { linkedRef, useSiteMap } from './reference';

interface Row {
  id: string;
  name: string;
  cls: ObjectClass;
  count: number;
  first?: string;
  last?: string;
  ref: string;
  /** Degrees, Fixed and linked only. */
  error: number | null;
}

function TimeCell({ iso }: { iso?: string }) {
  if (!iso) return <td className="pr-3">—</td>;
  const d = new Date(iso);
  return (
    <td className="pr-3 font-mono whitespace-nowrap" title={formatLocal(d)}>
      {formatUtc(d)}
    </td>
  );
}

export function ObjectsView() {
  const { selectedObjectId, selectObject, setForm } = useUi();
  const objects = useLiveQuery(() => db.objects.toArray(), []);
  const observations = useLiveQuery(() => db.observations.toArray(), []);
  const cat = useCatalogue();
  const sites = useSiteMap();
  const [query, setQuery] = useState('');
  const [cls, setCls] = useState<ObjectClass | ''>('');

  const rows = useMemo<Row[]>(() => {
    if (!objects || !observations) return [];
    const by = new Map<string, Observation[]>();
    for (const o of observations) {
      const list = by.get(o.objectId) ?? [];
      list.push(o);
      by.set(o.objectId, list);
    }
    return objects
      .map((o) => {
        const obs = by.get(o.id) ?? [];
        const times = obs.map((x) => x.time).sort();
        const ref = linkedRef(cat, o);
        let error: number | null = null;
        if (ref && sites && o.cls === 'fixed') {
          const used = obs.filter((x) => x.includeInEstimate);
          error = estimateError(ref, objectStats(o, obs).estimate, used, sites);
        }
        return {
          id: o.id,
          name: o.name,
          cls: o.cls,
          count: times.length,
          first: times[0],
          last: times.at(-1),
          ref: ref ? refLabel(ref) : '',
          error,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [objects, observations, cat, sites]);

  const q = query.trim().toLowerCase();
  const shown = rows.filter((r) => (!cls || r.cls === cls) && (!q || r.name.toLowerCase().includes(q)));

  return (
    <main className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">Objects</h2>
          <input
            type="search"
            className={`${input} w-48`}
            placeholder="Filter by name"
            aria-label="Filter objects"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className={input}
            aria-label="Class"
            value={cls}
            onChange={(e) => setCls(e.target.value as ObjectClass | '')}
          >
            <option value="">All classes</option>
            {OBJECT_CLASSES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <button className={btn} onClick={() => setForm({ mode: 'new' })}>
            New observation
          </button>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">Nothing logged yet.</p>
        ) : (
          <table className="text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="pr-3 font-normal">Name</th>
                <th className="pr-3 font-normal">Class</th>
                <th className="pr-3 font-normal">Observations</th>
                <th className="pr-3 font-normal">First observed</th>
                <th className="pr-3 font-normal">Last observed</th>
                <th className="pr-3 font-normal">Reference</th>
                <th className="pr-3 font-normal">Estimate error</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr
                  key={r.id}
                  className={`border-t border-border ${r.id === selectedObjectId ? 'bg-accent/15' : ''}`}
                >
                  <td className="py-1 pr-3">
                    <button className="text-left hover:text-accent" onClick={() => selectObject(r.id)}>
                      {r.name}
                    </button>
                  </td>
                  <td className="pr-3">{classLabel(r.cls)}</td>
                  <td className="pr-3 font-mono">{r.count}</td>
                  <TimeCell iso={r.first} />
                  <TimeCell iso={r.last} />
                  <td className="pr-3">{r.ref || '—'}</td>
                  <td className="pr-3 font-mono">{r.error === null ? '—' : formatSeparation(r.error)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {selectedObjectId && (
        <aside className="w-[46rem] max-w-[60%] shrink-0 overflow-auto border-l border-border bg-panel p-4">
          <ObjectPanel objectId={selectedObjectId} />
        </aside>
      )}
    </main>
  );
}
