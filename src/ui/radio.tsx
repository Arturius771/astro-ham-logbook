import { Fragment, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Attachment, type Contact, type Downlink, type Site } from '../db/db';
import { contactLocator, contactPosition, deleteContact, deleteDownlink } from '../db/radio';
import { formatLocal, formatUtc } from '../lib/format';
import { greatCircle } from '../lib/geo';
import { DOWNLINK_MODES, fileKind, propLabel, QSL_VALUES } from '../lib/ham';
import { useUi } from '../state/ui';
import { Lightbox, Thumb, useObjectUrl } from './photos';
import { btn } from './styles';
import { fmtEpoch } from './satellite';

export function UtcTime({ iso }: { iso: string }) {
  return (
    <span className="font-mono whitespace-nowrap" title={formatLocal(new Date(iso))}>
      {formatUtc(new Date(iso))}
    </span>
  );
}

export const modeText = (c: Pick<Contact, 'mode' | 'modeOther'>) =>
  c.mode === 'other' ? c.modeOther || 'Other' : c.mode;

export const downlinkModeText = (d: Pick<Downlink, 'mode' | 'modeOther'>) =>
  d.mode === 'other'
    ? d.modeOther || 'Other'
    : (DOWNLINK_MODES.find((m) => m.value === d.mode)?.label ?? d.mode);

/** Distance and bearing from a contact's site, or null when either end has no position. */
export function contactPath(c: Contact, site: Site | undefined) {
  const p = contactPosition(c);
  if (!p || !site) return null;
  return greatCircle(site.lat, site.lon, p.lat, p.lon);
}

export const fmtKm = (km: number) => `${Math.round(km).toLocaleString('en')} km`;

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

function TextViewer({ file }: { file: Attachment }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void file.blob.text().then((t) => live && setText(t));
    return () => {
      live = false;
    };
  }, [file.blob]);
  return (
    <pre
      className="max-h-64 overflow-auto rounded border border-border bg-input p-2 font-mono text-xs whitespace-pre"
      data-testid="text-viewer"
      aria-label={`Contents of ${file.fileName}`}
    >
      {text ?? '…'}
    </pre>
  );
}

function AudioPlayer({ file }: { file: Attachment }) {
  const url = useObjectUrl(file.blob);
  return url ? <audio controls src={url} aria-label={file.fileName} className="h-8 w-full max-w-sm" /> : null;
}

const fmtSize = (b: number) =>
  b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${(b / 1024).toFixed(0)} kB` : `${b} B`;

/** Files of one record: image thumbnails (lightbox), text/CSV viewers, audio players. */
export function AttachmentList({ files }: { files: Attachment[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const images = files.filter((f) => fileKind(f.type, f.fileName) === 'image');
  const others = files.filter((f) => fileKind(f.type, f.fileName) !== 'image');
  if (files.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {images.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {images.map((f, i) => (
            <Thumb key={f.id} photo={f} onOpen={() => setOpen(i)} />
          ))}
        </div>
      )}
      {others.map((f) => {
        const kind = fileKind(f.type, f.fileName);
        return (
          <div key={f.id} className="flex flex-col gap-1 text-sm" data-testid="attachment">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono">{f.fileName}</span>
              <span className="text-muted">{fmtSize(f.size)}</span>
              {f.caption && <span className="text-muted">{f.caption}</span>}
              {kind === 'text' && (
                <button className={btn} onClick={() => setViewing(viewing === f.id ? null : f.id)}>
                  {viewing === f.id ? 'Hide' : 'View'}
                </button>
              )}
            </div>
            {kind === 'text' && viewing === f.id && <TextViewer file={f} />}
            {kind === 'audio' && <AudioPlayer file={f} />}
          </div>
        );
      })}
      {open !== null && (
        <Lightbox photos={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

function useAttachments(ownerIds: string[]) {
  const key = ownerIds.join(',');
  return useLiveQuery(
    () => (ownerIds.length ? db.attachments.where('ownerId').anyOf(ownerIds).sortBy('createdAt') : []),
    [key],
  );
}

/** Details of one contact, with edit and delete. */
export function ContactPanel({ id }: { id: string }) {
  const { setContactForm, selectContact } = useUi();
  const c = useLiveQuery(() => db.contacts.get(id), [id]);
  const site = useLiveQuery(() => (c?.siteId ? db.sites.get(c.siteId) : undefined), [c?.siteId]);
  const sat = useLiveQuery(() => (c?.satId ? db.objects.get(c.satId) : undefined), [c?.satId]);
  const files = useAttachments([id]);
  if (!c) return null;
  const path = contactPath(c, site);
  const pos = contactPosition(c);
  const qsl = (v: string) => QSL_VALUES.find((q) => q.value === v)?.label ?? v;
  const rows: [string, React.ReactNode][] = [
    ['Time on', <UtcTime key="t" iso={c.timeOn} />],
    ['Frequency', c.freq !== null ? `${c.freq} MHz` : '—'],
    ['Band', c.band || '—'],
    ['Mode', modeText(c)],
    ['RST sent / rcvd', `${c.rstSent || '—'} / ${c.rstRcvd || '—'}`],
    [
      'Their location',
      pos ? `${contactLocator(c)} (${pos.lat.toFixed(4)}, ${pos.lon.toFixed(4)})` : 'None (not pinned)',
    ],
    ['Name', c.name || '—'],
    ['QTH', c.qth || '—'],
    ['My site', site?.name ?? '—'],
    ['Distance', path ? fmtKm(path.distanceKm) : '—'],
    ['Bearing', path ? `${path.bearingDeg.toFixed(0)}°` : '—'],
    ['Power', c.power !== null ? `${c.power} W` : '—'],
    ['Propagation', c.prop ? propLabel(c.prop) : '—'],
  ];
  if (c.prop === 'SAT' || c.satId || c.satName) rows.push(['Via satellite', sat?.name ?? (c.satName || '—')]);
  rows.push(['QSL sent / rcvd', `${qsl(c.qslSent) || '—'} / ${qsl(c.qslRcvd) || '—'}`]);
  return (
    <section aria-label="Contact" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-mono text-lg font-semibold">{c.call}</h2>
        <span className="ml-auto flex gap-1">
          <button className={btn} onClick={() => setContactForm({ mode: 'edit', id })}>
            Edit
          </button>
          <ConfirmDelete
            label="Delete"
            onConfirm={() => {
              selectContact(null);
              void deleteContact(id);
            }}
          />
          <button className={btn} onClick={() => selectContact(null)}>
            Close
          </button>
        </span>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
        {rows.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="text-muted">{k}</dt>
            <dd data-testid={`contact-${k.toLowerCase().replace(/[^a-z]/g, '')}`}>{v}</dd>
          </Fragment>
        ))}
      </dl>
      {c.notes && <p className="text-sm whitespace-pre-wrap">{c.notes}</p>}
      {files && <AttachmentList files={files} />}
    </section>
  );
}

/** Satellite Downlinks tab: gallery of all images, then each downlink with its files. */
export function DownlinksTab({ objectId }: { objectId: string }) {
  const setDownlinkForm = useUi((s) => s.setDownlinkForm);
  const downlinks = useLiveQuery(
    () => db.downlinks.where('objectId').equals(objectId).reverse().sortBy('aos'),
    [objectId],
  );
  const sites = useLiveQuery(() => db.sites.toArray(), []);
  const orbits = useLiveQuery(() => db.orbits.where('objectId').equals(objectId).toArray(), [objectId]);
  const files = useAttachments((downlinks ?? []).map((d) => d.id));
  const [expanded, setExpanded] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  if (!downlinks || !files) return null;
  const images = files.filter((f) => fileKind(f.type, f.fileName) === 'image');
  return (
    <section aria-label="Downlinks" className="flex flex-col gap-3">
      <div>
        <button className={btn} onClick={() => setDownlinkForm({ mode: 'new', objectId })}>
          New downlink
        </button>
      </div>
      {images.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Images</h3>
          <div className="flex flex-wrap gap-1" aria-label="Image gallery">
            {images.map((f, i) => (
              <Thumb key={f.id} photo={f} onOpen={() => setOpen(i)} />
            ))}
          </div>
        </div>
      )}
      {downlinks.length === 0 ? (
        <p className="text-sm text-muted">No downlinks.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="pr-2 font-normal">AOS (UTC)</th>
              <th className="pr-2 font-normal">MHz</th>
              <th className="pr-2 font-normal">Mode</th>
              <th className="pr-2 font-normal">Files</th>
              <th className="font-normal" />
            </tr>
          </thead>
          <tbody>
            {downlinks.map((d) => {
              const own = files.filter((f) => f.ownerId === d.id);
              const isOpen = expanded === d.id;
              const orbit = orbits?.find((o) => o.id === d.orbitId);
              return (
                <Fragment key={d.id}>
                  <tr className="border-t border-border" data-testid="downlink-row">
                    <td className="py-1 pr-2">
                      <UtcTime iso={d.aos} />
                    </td>
                    <td className="pr-2 font-mono">{d.freq}</td>
                    <td className="pr-2">{downlinkModeText(d)}</td>
                    <td className="pr-2 font-mono">{own.length}</td>
                    <td className="py-1">
                      <button
                        className={btn}
                        aria-expanded={isOpen}
                        onClick={() => setExpanded(isOpen ? null : d.id)}
                      >
                        {isOpen ? 'Less' : 'More'}
                      </button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={5}>
                        <div className="flex flex-col gap-2 p-2 text-sm">
                          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                            <dt className="text-muted">LOS</dt>
                            <dd>{d.los ? <UtcTime iso={d.los} /> : '—'}</dd>
                            <dt className="text-muted">Site</dt>
                            <dd>{sites?.find((s) => s.id === d.siteId)?.name ?? '—'}</dd>
                            <dt className="text-muted">Equipment</dt>
                            <dd>{d.equipment || '—'}</dd>
                            <dt className="text-muted">SNR</dt>
                            <dd>{d.snr !== null ? `${d.snr} dB` : '—'}</dd>
                            <dt className="text-muted">Max elevation</dt>
                            <dd>{d.maxEl !== null ? `${d.maxEl}°` : '—'}</dd>
                            <dt className="text-muted">Orbit solution</dt>
                            <dd>{orbit ? `valid at ${fmtEpoch(orbit.epoch)}` : '—'}</dd>
                          </dl>
                          {d.notes && <p className="whitespace-pre-wrap">{d.notes}</p>}
                          <AttachmentList files={own} />
                          <div className="flex gap-1">
                            <button
                              className={btn}
                              onClick={() => setDownlinkForm({ mode: 'edit', id: d.id })}
                            >
                              Edit
                            </button>
                            <ConfirmDelete
                              label="Delete downlink"
                              onConfirm={() => void deleteDownlink(d.id)}
                            />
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
      {open !== null && (
        <Lightbox photos={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}

/** Satellite QSOs tab: contacts made via this satellite. */
export function QsosTab({ objectId }: { objectId: string }) {
  const { setContactForm, setView, selectContact } = useUi();
  const contacts = useLiveQuery(
    () => db.contacts.where('satId').equals(objectId).reverse().sortBy('timeOn'),
    [objectId],
  );
  const sites = useLiveQuery(() => db.sites.toArray(), []);
  if (!contacts || !sites) return null;
  return (
    <section aria-label="QSOs" className="flex flex-col gap-2">
      <div>
        <button className={btn} onClick={() => setContactForm({ mode: 'new', satId: objectId })}>
          New contact
        </button>
      </div>
      {contacts.length === 0 ? (
        <p className="text-sm text-muted">No contacts via this satellite.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="pr-2 font-normal">Time on (UTC)</th>
              <th className="pr-2 font-normal">Call</th>
              <th className="pr-2 font-normal">Mode</th>
              <th className="pr-2 font-normal">Locator</th>
              <th className="pr-2 font-normal">Distance</th>
            </tr>
          </thead>
          <tbody>
            {contacts.map((c) => {
              const path = contactPath(
                c,
                sites.find((s) => s.id === c.siteId),
              );
              return (
                <tr key={c.id} className="border-t border-border" data-testid="sat-qso-row">
                  <td className="py-1 pr-2">
                    <UtcTime iso={c.timeOn} />
                  </td>
                  <td className="pr-2 font-mono">
                    <button
                      className="hover:text-accent"
                      onClick={() => {
                        setView('radio');
                        selectContact(c.id);
                      }}
                    >
                      {c.call}
                    </button>
                  </td>
                  <td className="pr-2">{modeText(c)}</td>
                  <td className="pr-2 font-mono">{contactLocator(c) || '—'}</td>
                  <td className="pr-2 font-mono">{path ? fmtKm(path.distanceKm) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
