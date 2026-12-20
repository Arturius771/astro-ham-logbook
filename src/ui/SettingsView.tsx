import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Site } from '../db/db';
import { deleteSite, saveSite, validateSite, type SiteInput } from '../db/sites';
import { toMaidenhead } from '../lib/maidenhead';
import { useUi } from '../state/ui';
import { BackupSettings, StorageUsage } from './BackupSettings';
import { setStationCall, stationCall } from '../db/radio';

/** Station callsign, written as STATION_CALLSIGN in ADIF exports (MY_GRIDSQUARE comes from each contact's site). */
function StationCall() {
  const [call, setCall] = useState(stationCall);
  return (
    <label className="flex flex-col gap-1 text-xs text-muted">
      Station callsign (ADIF export)
      <input
        className={`${input} w-40 font-mono uppercase`}
        value={call}
        onChange={(e) => {
          setCall(e.target.value.toUpperCase());
          setStationCall(e.target.value);
        }}
      />
    </label>
  );
}

const input = 'rounded border border-border bg-input px-2 py-1 text-sm text-text';
const btn = 'rounded border border-border px-2 py-1 text-sm hover:border-accent';

interface Draft {
  name: string;
  lat: string;
  lon: string;
  elevation: string;
  isDefault: boolean;
}

const emptyDraft: Draft = { name: '', lat: '', lon: '', elevation: '0', isDefault: false };

function toInput(d: Draft): SiteInput {
  return {
    name: d.name,
    lat: d.lat.trim() === '' ? NaN : Number(d.lat),
    lon: d.lon.trim() === '' ? NaN : Number(d.lon),
    elevation: d.elevation.trim() === '' ? NaN : Number(d.elevation),
    isDefault: d.isDefault,
  };
}

function SiteForm({ site, onDone }: { site?: Site; onDone: () => void }) {
  const [draft, setDraft] = useState<Draft>(
    site
      ? {
          name: site.name,
          lat: String(site.lat),
          lon: String(site.lon),
          elevation: String(site.elevation),
          isDefault: site.isDefault,
        }
      : emptyDraft,
  );
  const [error, setError] = useState<string | null>(null);
  const parsed = toInput(draft);
  const locator =
    validateSite({ ...parsed, name: 'x', elevation: 0 }) === null
      ? toMaidenhead(parsed.lat, parsed.lon)
      : '—';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateSite(parsed);
    setError(err);
    if (err) return;
    await saveSite(parsed, site?.id);
    onDone();
  };

  const field = (key: 'name' | 'lat' | 'lon' | 'elevation', label: string, width = 'w-28') => (
    <label className="flex flex-col gap-1 text-xs text-muted">
      {label}
      <input
        className={`${input} ${width}`}
        value={draft[key]}
        inputMode={key === 'name' ? 'text' : 'decimal'}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      />
    </label>
  );

  return (
    <form
      onSubmit={submit}
      className="flex flex-wrap items-end gap-3 rounded border border-border p-3"
      aria-label="Site"
    >
      {field('name', 'Name', 'w-48')}
      {field('lat', 'Latitude (°, N +)')}
      {field('lon', 'Longitude (°, E +)')}
      {field('elevation', 'Elevation (m)')}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.isDefault}
          onChange={(e) => setDraft({ ...draft, isDefault: e.target.checked })}
        />
        Default
      </label>
      <div className="text-sm">
        <span className="text-muted">Locator </span>
        <span className="font-mono" data-testid="locator-preview">
          {locator}
        </span>
      </div>
      <button type="submit" className={btn}>
        Save
      </button>
      <button type="button" className={btn} onClick={onDone}>
        Cancel
      </button>
      {error && (
        <p role="alert" className="w-full text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

function SiteRow({ site }: { site: Site }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (editing) {
    return (
      <tr>
        <td colSpan={7} className="py-2">
          <SiteForm site={site} onDone={() => setEditing(false)} />
        </td>
      </tr>
    );
  }
  return (
    <tr className="border-t border-border">
      <td className="py-1 pr-3">{site.name}</td>
      <td className="pr-3 font-mono">{site.lat.toFixed(4)}</td>
      <td className="pr-3 font-mono">{site.lon.toFixed(4)}</td>
      <td className="pr-3 font-mono">{site.elevation}</td>
      <td className="pr-3 font-mono">{toMaidenhead(site.lat, site.lon)}</td>
      <td className="pr-3">{site.isDefault ? 'Default' : ''}</td>
      <td className="flex gap-2 py-1">
        <button className={btn} onClick={() => setEditing(true)}>
          Edit
        </button>
        {confirming ? (
          <>
            <button className={`${btn} text-danger`} onClick={() => void deleteSite(site.id)}>
              Confirm delete
            </button>
            <button className={btn} onClick={() => setConfirming(false)}>
              Keep
            </button>
          </>
        ) : (
          <button className={btn} onClick={() => setConfirming(true)}>
            Delete
          </button>
        )}
      </td>
    </tr>
  );
}

export function SettingsView() {
  const sites = useLiveQuery(() => db.sites.orderBy('name').toArray(), []);
  const [adding, setAdding] = useState(false);
  const setView = useUi((s) => s.setView);
  return (
    <main className="flex-1 overflow-auto p-4">
      <div className="mb-3 flex items-center gap-3">
        <h2 className="text-lg font-semibold">Settings</h2>
        <button className={btn} onClick={() => setView('about')}>
          About
        </button>
      </div>
      <section aria-labelledby="sites-heading" className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <h3 id="sites-heading" className="font-semibold">
            Sites
          </h3>
          {!adding && (
            <button className={btn} onClick={() => setAdding(true)}>
              Add site
            </button>
          )}
        </div>
        {adding && <SiteForm onDone={() => setAdding(false)} />}
        {sites && sites.length > 0 ? (
          <table className="text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="pr-3 font-normal">Name</th>
                <th className="pr-3 font-normal">Lat</th>
                <th className="pr-3 font-normal">Lon</th>
                <th className="pr-3 font-normal">Elev (m)</th>
                <th className="pr-3 font-normal">Locator</th>
                <th className="pr-3 font-normal" />
                <th className="font-normal" />
              </tr>
            </thead>
            <tbody>
              {sites.map((s) => (
                <SiteRow key={s.id} site={s} />
              ))}
            </tbody>
          </table>
        ) : (
          !adding && <p className="text-sm text-muted">No sites.</p>
        )}
      </section>
      <section aria-labelledby="station-heading" className="mt-6 flex flex-col gap-2">
        <h3 id="station-heading" className="font-semibold">
          Station
        </h3>
        <StationCall />
      </section>
      <section aria-labelledby="backup-heading" className="mt-6 flex flex-col gap-3">
        <h3 id="backup-heading" className="font-semibold">
          Backup
        </h3>
        <BackupSettings />
      </section>
      <section aria-labelledby="storage-heading" className="mt-6 flex flex-col gap-2">
        <h3 id="storage-heading" className="font-semibold">
          Storage
        </h3>
        <StorageUsage />
      </section>
    </main>
  );
}
