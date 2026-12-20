import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Tle } from '../db/db';
import { deltaR } from '../lib/satellite';
import { useUi } from '../state/ui';
import { ObjectPanel } from './ObjectPanel';
import { EpochTime, statusLabel } from './satellite';
import { btn } from './styles';

/** Satellites page (SPEC §8.6): every Satellite-class object with status and captures. */
export function SatellitesView() {
  const { selectedObjectId, selectObject, setOrbitForm } = useUi();
  const objects = useLiveQuery(() => db.objects.where('cls').equals('satellite').sortBy('name'), []);
  const orbits = useLiveQuery(() => db.orbits.toArray(), []);
  const tles = useLiveQuery(() => db.tles.toArray(), []);
  const downlinks = useLiveQuery(() => db.downlinks.toArray(), []);

  const rows = useMemo(() => {
    if (!objects || !orbits || !tles || !downlinks) return [];
    const tlesBy = new Map<string, Tle[]>();
    for (const t of tles) tlesBy.set(t.objectId, [...(tlesBy.get(t.objectId) ?? []), t]);
    return objects.map((o) => {
      const sols = orbits.filter((s) => s.objectId === o.id).sort((a, b) => a.epoch.localeCompare(b.epoch));
      const drs = sols.map((s) => deltaR(s, tlesBy.get(o.id) ?? [])).filter((x): x is number => x !== null);
      return {
        obj: o,
        captures: sols.length,
        first: sols[0]?.epoch,
        last: sols.at(-1)?.epoch,
        best: drs.length ? Math.min(...drs) : null,
        downlinks: downlinks.filter((d) => d.objectId === o.id).length,
      };
    });
  }, [objects, orbits, tles, downlinks]);

  return (
    <main className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">Satellites</h2>
          <button className={btn} onClick={() => setOrbitForm({ mode: 'new' })}>
            New orbit solution
          </button>
        </div>
        {objects && objects.length === 0 ? (
          <p className="text-sm text-muted">No Satellite-class objects yet.</p>
        ) : (
          <table className="text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="pr-3 font-normal">Name</th>
                <th className="pr-3 font-normal">Status</th>
                <th className="pr-3 font-normal">Captures</th>
                <th className="pr-3 font-normal">First capture</th>
                <th className="pr-3 font-normal">Last capture</th>
                <th className="pr-3 font-normal">Best |Δr|</th>
                <th className="pr-3 font-normal">Downlinks</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.obj.id}
                  className={`border-t border-border ${r.obj.id === selectedObjectId ? 'bg-accent/15' : ''}`}
                  data-testid="satellite-row"
                >
                  <td className="py-1 pr-3">
                    <button className="text-left hover:text-accent" onClick={() => selectObject(r.obj.id)}>
                      {r.obj.name}
                    </button>
                  </td>
                  <td className="pr-3">
                    {statusLabel(r.obj.status.state)}
                    {r.obj.status.date && (
                      <span className="ml-1 font-mono text-muted">{r.obj.status.date}</span>
                    )}
                  </td>
                  <td className="pr-3 font-mono">{r.captures}</td>
                  <td className="pr-3">{r.first ? <EpochTime iso={r.first} /> : '—'}</td>
                  <td className="pr-3">{r.last ? <EpochTime iso={r.last} /> : '—'}</td>
                  <td className="pr-3 font-mono">{r.best === null ? '—' : `${r.best.toFixed(3)} km`}</td>
                  <td className="pr-3 font-mono" data-testid="downlink-count">
                    {r.downlinks}
                  </td>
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
