import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Contact, type Site } from '../db/db';
import { contactLocator, contactPosition, exportContacts, importContacts, stationCall } from '../db/radio';
import { buildAdi, importRows, type ImportRow } from '../lib/adif';
import { bandIndex } from '../lib/ham';
import { useUi } from '../state/ui';
import { ContactPanel, contactPath, fmtKm, modeText, UtcTime } from './radio';
import { btn, input, label } from './styles';

interface Filters {
  search: string;
  band: string;
  mode: string;
  from: string;
  to: string;
}

const NO_FILTERS: Filters = { search: '', band: '', mode: '', from: '', to: '' };

export function filterContacts(list: Contact[], f: Filters): Contact[] {
  const q = f.search.trim().toLowerCase();
  return list.filter(
    (c) =>
      (!q || [c.call, c.name, c.qth].some((s) => s.toLowerCase().includes(q))) &&
      (!f.band || c.band === f.band) &&
      (!f.mode || modeText(c) === f.mode) &&
      (!f.from || c.timeOn.slice(0, 10) >= f.from) &&
      (!f.to || c.timeOn.slice(0, 10) <= f.to),
  );
}

function countBy(list: Contact[], key: (c: Contact) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const c of list) m.set(key(c), (m.get(key(c)) ?? 0) + 1);
  return [...m.entries()];
}

function Stats({ list, sites }: { list: Contact[]; sites: Map<string, Site> }) {
  let longest: { c: Contact; km: number } | null = null;
  for (const c of list) {
    const p = contactPath(c, c.siteId ? sites.get(c.siteId) : undefined);
    if (p && (!longest || p.distanceKm > longest.km)) longest = { c, km: p.distanceKm };
  }
  const bands = countBy(list, (c) => c.band || '—').sort((a, b) => bandIndex(a[0]) - bandIndex(b[0]));
  const modes = countBy(list, modeText).sort((a, b) => b[1] - a[1]);
  return (
    <section aria-label="Stats" className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
      <span>
        <span className="text-muted">Total </span>
        <span className="font-mono" data-testid="stat-total">
          {list.length}
        </span>
      </span>
      <span>
        <span className="text-muted">Unique calls </span>
        <span className="font-mono" data-testid="stat-unique">
          {new Set(list.map((c) => c.call)).size}
        </span>
      </span>
      <span>
        <span className="text-muted">Longest </span>
        <span className="font-mono" data-testid="stat-longest">
          {longest ? `${fmtKm(longest.km)} (${longest.c.call})` : '—'}
        </span>
      </span>
      <span data-testid="stat-bands">
        <span className="text-muted">By band </span>
        <span className="font-mono">{bands.map(([b, n]) => `${b} ${n}`).join(' · ') || '—'}</span>
      </span>
      <span data-testid="stat-modes">
        <span className="text-muted">By mode </span>
        <span className="font-mono">{modes.map(([m, n]) => `${m} ${n}`).join(' · ') || '—'}</span>
      </span>
    </section>
  );
}

/** ADIF import preview: row errors, rows without a location, then commit or cancel. */
function ImportPreview({
  name,
  rows,
  onDone,
}: {
  name: string;
  rows: ImportRow[];
  onDone: (msg: string) => void;
}) {
  const ok = rows.filter((r) => r.contact);
  const bad = rows.filter((r) => !r.contact);
  const noLoc = ok.filter((r) => !contactPosition(r.contact!));
  const [saving, setSaving] = useState(false);
  return (
    <section
      aria-label="ADIF import preview"
      className="flex flex-col gap-2 rounded border border-border p-3 text-sm"
    >
      <h3 className="font-semibold">
        {name}: {rows.length} records
      </h3>
      <p data-testid="import-summary">
        {ok.length} ready to import
        {bad.length > 0 && `, ${bad.length} with errors (skipped)`}
        {noLoc.length > 0 && `, ${noLoc.length} without a location (imported, not pinned)`}.
      </p>
      {bad.length > 0 && (
        <div>
          <h4 className="text-xs text-muted">Row errors</h4>
          <ul className="max-h-40 overflow-auto font-mono text-xs" aria-label="Row errors">
            {bad.map((r) => (
              <li key={r.n}>
                #{r.n} {r.call || '(no call)'}: {r.errors.join('; ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      {noLoc.length > 0 && (
        <div>
          <h4 className="text-xs text-muted">No location</h4>
          <p className="max-h-24 overflow-auto font-mono text-xs" aria-label="No location">
            {noLoc.map((r) => `#${r.n} ${r.call}`).join(', ')}
          </p>
        </div>
      )}
      <div className="flex gap-2">
        <button
          className={btn}
          disabled={saving || ok.length === 0}
          onClick={() => {
            setSaving(true);
            void importContacts(ok.map((r) => r.contact!)).then((n) =>
              onDone(
                `Imported ${n} contacts.` +
                  (noLoc.length ? ` Not pinned (no location): ${noLoc.map((r) => r.call).join(', ')}.` : ''),
              ),
            );
          }}
        >
          Import {ok.length} contacts
        </button>
        <button className={btn} onClick={() => onDone('')}>
          Cancel
        </button>
      </div>
    </section>
  );
}

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function exportAdi(list: Contact[]) {
  const now = new Date();
  const sorted = [...list].sort((a, b) => a.timeOn.localeCompare(b.timeOn));
  download(
    buildAdi(await exportContacts(sorted), stationCall(), now),
    `logbook-${now.toISOString().slice(0, 10)}.adi`,
  );
}

/** Radio page (SPEC §9.2): contacts table, filters, stats, ADIF import and export. */
export function RadioView() {
  const { selectedContactId, selectContact, setContactForm, setDownlinkForm } = useUi();
  const contacts = useLiveQuery(() => db.contacts.orderBy('timeOn').reverse().toArray(), []);
  const siteList = useLiveQuery(() => db.sites.toArray(), []);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [preview, setPreview] = useState<{ name: string; rows: ImportRow[] } | null>(null);
  const [message, setMessage] = useState('');
  const sites = useMemo(() => new Map((siteList ?? []).map((s) => [s.id, s])), [siteList]);
  const shown = useMemo(() => filterContacts(contacts ?? [], filters), [contacts, filters]);
  const bands = useMemo(
    () =>
      [...new Set((contacts ?? []).map((c) => c.band).filter(Boolean))].sort(
        (a, b) => bandIndex(a) - bandIndex(b),
      ),
    [contacts],
  );
  const modes = useMemo(() => [...new Set((contacts ?? []).map(modeText))].sort(), [contacts]);
  const filtered = Object.values(filters).some(Boolean);
  const setF = (k: keyof Filters, v: string) => setFilters((f) => ({ ...f, [k]: v }));

  return (
    <main className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-2 text-lg font-semibold">Radio</h2>
          <button className={btn} onClick={() => setContactForm({ mode: 'new' })}>
            New contact
          </button>
          <button className={btn} onClick={() => setDownlinkForm({ mode: 'new' })}>
            New downlink
          </button>
          <label className={`${btn} cursor-pointer`}>
            Import ADIF
            <input
              type="file"
              accept=".adi,.adif,text/plain"
              aria-label="Import ADIF"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setMessage('');
                void f.text().then((t) => setPreview({ name: f.name, rows: importRows(t) }));
              }}
            />
          </label>
          <button className={btn} disabled={!contacts?.length} onClick={() => void exportAdi(contacts ?? [])}>
            Export ADIF (all)
          </button>
          <button className={btn} disabled={!filtered || !shown.length} onClick={() => void exportAdi(shown)}>
            Export ADIF (filtered)
          </button>
        </div>
        {preview && (
          <ImportPreview
            name={preview.name}
            rows={preview.rows}
            onDone={(msg) => {
              setPreview(null);
              setMessage(msg);
            }}
          />
        )}
        {message && (
          <p role="status" className="text-sm" data-testid="import-message">
            {message}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-3" role="group" aria-label="Filters">
          <label className={label}>
            Find
            <input
              className={`${input} w-40`}
              value={filters.search}
              placeholder="Call, name, QTH"
              onChange={(e) => setF('search', e.target.value)}
            />
          </label>
          <label className={label}>
            Band
            <select className={input} value={filters.band} onChange={(e) => setF('band', e.target.value)}>
              <option value="">All</option>
              {bands.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
          <label className={label}>
            Mode
            <select className={input} value={filters.mode} onChange={(e) => setF('mode', e.target.value)}>
              <option value="">All</option>
              {modes.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className={label}>
            From
            <input
              type="date"
              className={input}
              value={filters.from}
              onChange={(e) => setF('from', e.target.value)}
            />
          </label>
          <label className={label}>
            To
            <input
              type="date"
              className={input}
              value={filters.to}
              onChange={(e) => setF('to', e.target.value)}
            />
          </label>
          {filtered && (
            <button className={btn} onClick={() => setFilters(NO_FILTERS)}>
              Clear
            </button>
          )}
        </div>
        <Stats list={shown} sites={sites} />
        {contacts && contacts.length === 0 ? (
          <p className="text-sm text-muted">No contacts yet.</p>
        ) : (
          <table className="text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="pr-3 font-normal">Time on (UTC)</th>
                <th className="pr-3 font-normal">Call</th>
                <th className="pr-3 font-normal">MHz</th>
                <th className="pr-3 font-normal">Band</th>
                <th className="pr-3 font-normal">Mode</th>
                <th className="pr-3 font-normal">RST s/r</th>
                <th className="pr-3 font-normal">Locator</th>
                <th className="pr-3 font-normal">Distance</th>
                <th className="pr-3 font-normal">Bearing</th>
                <th className="pr-3 font-normal">Name</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => {
                const path = contactPath(c, c.siteId ? sites.get(c.siteId) : undefined);
                return (
                  <tr
                    key={c.id}
                    className={`border-t border-border ${c.id === selectedContactId ? 'bg-accent/15' : ''}`}
                    data-testid="contact-row"
                  >
                    <td className="py-0.5 pr-3">
                      <UtcTime iso={c.timeOn} />
                    </td>
                    <td className="pr-3 font-mono">
                      <button className="hover:text-accent" onClick={() => selectContact(c.id)}>
                        {c.call}
                      </button>
                    </td>
                    <td className="pr-3 font-mono">{c.freq ?? '—'}</td>
                    <td className="pr-3">{c.band || '—'}</td>
                    <td className="pr-3">{modeText(c)}</td>
                    <td className="pr-3 font-mono">
                      {c.rstSent || '—'}/{c.rstRcvd || '—'}
                    </td>
                    <td className="pr-3 font-mono">
                      {contactLocator(c) || <span className="text-muted">none</span>}
                    </td>
                    <td className="pr-3 font-mono">{path ? fmtKm(path.distanceKm) : '—'}</td>
                    <td className="pr-3 font-mono">{path ? `${path.bearingDeg.toFixed(0)}°` : '—'}</td>
                    <td className="pr-3">{c.name}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {selectedContactId && (
        <aside className="w-[28rem] max-w-[45%] shrink-0 overflow-auto border-l border-border bg-panel p-4">
          <ContactPanel id={selectedContactId} />
        </aside>
      )}
    </main>
  );
}
