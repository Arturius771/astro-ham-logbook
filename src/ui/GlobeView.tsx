import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { gastHours, lstHours } from '../lib/frames';
import { formatHours } from '../lib/format';
import { LAYERS, useUi } from '../state/ui';
import { GlobeScene } from '../scene/GlobeScene';
import { useSceneTime } from './useNow';
import { ObjectPanel } from './ObjectPanel';
import { btn } from './styles';
import { formatDuration } from '../lib/orbit';
import { fmtEpoch } from './satellite';
import { ContactPanel } from './radio';

function LayerPanel() {
  const { layers, toggleLayer, setForm, setOrbitForm, setContactForm } = useUi();
  return (
    <aside className="w-52 shrink-0 border-r border-border bg-panel p-3 text-sm" aria-label="Layers">
      <button className={`${btn} mb-2 w-full`} onClick={() => setForm({ mode: 'new' })}>
        New observation
      </button>
      <button className={`${btn} mb-3 w-full`} onClick={() => setOrbitForm({ mode: 'new' })}>
        New orbit solution
      </button>
      <button className={`${btn} mb-3 w-full`} onClick={() => setContactForm({ mode: 'new' })}>
        New contact
      </button>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Layers</h2>
      <ul className="flex flex-col gap-1">
        {LAYERS.map((l) => (
          <li key={l.key}>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={layers[l.key]} onChange={() => toggleLayer(l.key)} />
              {l.label}
            </label>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** For the selected orbit solution: "valid at ⟨epoch⟩" and the Δt from epoch of the scene clock. */
function OrbitReadout() {
  const time = useSceneTime();
  const id = useUi((s) => s.selectedOrbitId);
  const sol = useLiveQuery(() => (id ? db.orbits.get(id) : undefined), [id]);
  const obj = useLiveQuery(() => (sol ? db.objects.get(sol.objectId) : undefined), [sol?.objectId]);
  if (!id || !sol || !obj) return null;
  return (
    <div
      className="pointer-events-none absolute top-3 right-3 rounded border border-border bg-panel/80 px-2 py-1 font-mono text-sm"
      aria-label="Orbit epoch"
    >
      <div>
        {obj.name} valid at {fmtEpoch(sol.epoch)}
      </div>
      <div data-testid="dt-from-epoch">
        Δt from epoch {formatDuration((time.getTime() - Date.parse(sol.epoch)) / 1000)}
      </div>
    </div>
  );
}

function SiderealReadout() {
  const time = useSceneTime();
  const site = useLiveQuery(() => db.sites.filter((s) => s.isDefault).first(), []);
  return (
    <div
      className="pointer-events-none absolute bottom-3 left-3 rounded border border-border bg-panel/80 px-2 py-1 font-mono text-sm"
      aria-label="Sidereal time"
    >
      <div data-testid="gast">GAST {formatHours(gastHours(time))}</div>
      <div data-testid="lst">
        {site ? `LST ${formatHours(lstHours(time, site.lon))} (${site.name})` : 'LST: no default site'}
      </div>
    </div>
  );
}

export function GlobeView() {
  const selected = useUi((s) => s.selectedObjectId);
  const contact = useUi((s) => s.selectedContactId);
  return (
    <div className="flex min-h-0 flex-1">
      <LayerPanel />
      <div className="relative min-w-0 flex-1">
        <GlobeScene />
        <SiderealReadout />
        <OrbitReadout />
      </div>
      {selected && (
        <aside className="w-[38rem] max-w-[50%] shrink-0 overflow-auto border-l border-border bg-panel p-4">
          <ObjectPanel objectId={selected} />
        </aside>
      )}
      {!selected && contact && (
        <aside className="w-[28rem] max-w-[40%] shrink-0 overflow-auto border-l border-border bg-panel p-4">
          <ContactPanel id={contact} />
        </aside>
      )}
    </div>
  );
}
