import { Fragment, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, METHODS, OBJECT_CLASSES, type Observation, type Photo } from '../db/db';
import {
  deleteObject,
  deleteObservation,
  setIncluded,
  setPhotoCaption,
  updateObjectNotes,
} from '../db/observations';
import { formatSeparation } from '../lib/angles';
import { formatDec, formatLocal, formatRa, formatUtc } from '../lib/format';
import { objectStats } from '../lib/objectStats';
import { useClock } from '../state/clock';
import { useUi } from '../state/ui';
import { Lightbox, Thumb } from './photos';
import { useCatalogue } from '../data/catalogue';
import { estimateError, observationError } from '../lib/reveal';
import { ConvergenceChart, linkedRef, ReferenceHeader, useSiteMap } from './reference';
import { btn, input } from './styles';
import { SatelliteTabs, StatusEditor } from './satellite';

export const classLabel = (cls: string) => OBJECT_CLASSES.find((c) => c.value === cls)?.label ?? cls;

export function methodLabel(o: Pick<Observation, 'method' | 'methodOther'>): string {
  if (o.method === 'other') return o.methodOther || 'Other';
  return METHODS.find((m) => m.value === o.method)?.label ?? o.method;
}

function Time({ iso, ms }: { iso: string; ms?: boolean }) {
  const d = new Date(iso);
  const text = ms ? `${iso.slice(0, 23).replace('T', ' ')} UTC` : formatUtc(d);
  return (
    <span className="font-mono whitespace-nowrap" title={formatLocal(d)}>
      {text}
    </span>
  );
}

function OutlierIcon() {
  return (
    <span
      className="text-outlier"
      title="More than 3σ from the estimate made without it"
      aria-label="Outlier"
    >
      ⚠
    </span>
  );
}

function ConfirmButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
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

function NotesEditor({ id, notes }: { id: string; notes: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(notes);
  if (!editing)
    return (
      <div className="flex items-start gap-2 text-sm">
        <p className="whitespace-pre-wrap text-muted">{notes || 'No notes.'}</p>
        <button
          className={btn}
          onClick={() => {
            setText(notes);
            setEditing(true);
          }}
        >
          Edit notes
        </button>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <textarea
        className={`${input} h-20`}
        aria-label="Object notes"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex gap-2">
        <button
          className={btn}
          onClick={() => {
            void updateObjectNotes(id, text);
            setEditing(false);
          }}
        >
          Save notes
        </button>
        <button className={btn} onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function CaptionEditor({ photo }: { photo: Photo }) {
  const [text, setText] = useState(photo.caption);
  return (
    <input
      className={`${input} w-48`}
      aria-label={`Caption for ${photo.fileName}`}
      placeholder="Caption"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== photo.caption && void setPhotoCaption(photo.id, text)}
    />
  );
}

function ObservationDetails({
  obs,
  photos,
  siteName,
  ms,
  onOpenPhoto,
}: {
  obs: Observation;
  photos: Photo[];
  siteName: string;
  ms: boolean;
  onOpenPhoto: (p: Photo) => void;
}) {
  const setForm = useUi((s) => s.setForm);
  const c = obs.conditions;
  const rows: [string, React.ReactNode][] = [
    ['Time', <Time iso={obs.time} ms={ms} key="t" />],
    ['Site', siteName],
    [
      'RA (as entered)',
      <span className="font-mono" key="ra">
        {obs.raText}
      </span>,
    ],
    [
      'Dec (as entered)',
      <span className="font-mono" key="dec">
        {obs.decText}
      </span>,
    ],
    ['Equinox', obs.equinox === 'J2000' ? 'J2000' : 'Of date'],
    [
      'J2000',
      <span className="font-mono" key="j">
        {formatRa(obs.ra)} {formatDec(obs.dec)}
      </span>,
    ],
    ['Uncertainty', `${obs.uncertainty}′`],
    ['Method', methodLabel(obs)],
    ['Instrument', obs.instrument || '—'],
    [
      'Conditions',
      [
        c.seeing != null && `seeing ${c.seeing}`,
        c.transparency != null && `transparency ${c.transparency}`,
        c.bortle != null && `Bortle ${c.bortle}`,
        c.notes,
      ]
        .filter(Boolean)
        .join(', ') || '—',
    ],
    [
      'Notes',
      <span className="whitespace-pre-wrap" key="n">
        {obs.notes || '—'}
      </span>,
    ],
  ];
  if (obs.loggedInPlanningMode) rows.push(['Logged in', 'Planning mode']);
  if (obs.editedAfterReveal) rows.push(['Skill stats', 'Not counted (edited after reveal)']);
  return (
    <div className="flex flex-col gap-2 p-2">
      <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1 text-sm">
        {rows.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="text-muted">{k}</dt>
            <dd>{v}</dd>
          </Fragment>
        ))}
      </dl>
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {photos.map((p) => (
            <li key={p.id} className="flex items-center gap-2">
              <Thumb photo={p} onOpen={() => onOpenPhoto(p)} />
              <CaptionEditor photo={p} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <button className={btn} onClick={() => setForm({ mode: 'edit', id: obs.id })}>
          Edit
        </button>
        <ConfirmButton label="Delete observation" onConfirm={() => void deleteObservation(obs.id)} />
      </div>
    </div>
  );
}

/** Object panel: header, estimate (Fixed), history and gallery. */
export function ObjectPanel({ objectId }: { objectId: string }) {
  const { selectedObservationId, selectObservation, selectObject, setForm } = useUi();
  const setTime = useClock((s) => s.setTime);
  const obj = useLiveQuery(() => db.objects.get(objectId), [objectId]);
  const observations = useLiveQuery(
    () => db.observations.where('objectId').equals(objectId).toArray(),
    [objectId],
  );
  const photos = useLiveQuery(() => db.photos.where('objectId').equals(objectId).toArray(), [objectId]);
  const sites = useLiveQuery(() => db.sites.toArray(), []);
  const siteMap = useSiteMap();
  const cat = useCatalogue();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<number | null>(null);

  const sorted = useMemo(
    () => [...(observations ?? [])].sort((a, b) => b.time.localeCompare(a.time)),
    [observations],
  );
  const stats = useMemo(() => (obj ? objectStats(obj, sorted) : null), [obj, sorted]);
  // Gallery order: by observation time (newest first), then by when the photo was added.
  const gallery = useMemo(() => {
    const order = new Map(sorted.map((o, i) => [o.id, i]));
    return [...(photos ?? [])].sort(
      (a, b) =>
        (order.get(a.observationId) ?? 0) - (order.get(b.observationId) ?? 0) ||
        a.createdAt.localeCompare(b.createdAt),
    );
  }, [photos, sorted]);

  if (obj === undefined || !observations || !stats) return null;
  if (obj === null) return null;

  const siteName = (id: string) => sites?.find((s) => s.id === id)?.name ?? '—';
  const ms = obj.cls === 'satellite';
  const est = stats.estimate;
  const ref = obj ? linkedRef(cat, obj) : null;
  const errOf = (o: Observation) => (ref && siteMap ? observationError(ref, o, siteMap) : null);
  const estErr =
    ref && siteMap
      ? estimateError(
          ref,
          est,
          sorted.filter((o) => o.includeInEstimate),
          siteMap,
        )
      : null;
  const openPhoto = (p: Photo) => setLightbox(gallery.findIndex((g) => g.id === p.id));

  const observationsBody = (
    <>
      <section aria-label="History">
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">History</h3>
        {sorted.length === 0 ? (
          <p className="text-sm text-muted">No observations.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="pr-2 font-normal">Time (UTC)</th>
                  <th className="pr-2 font-normal">Site</th>
                  <th className="pr-2 font-normal">RA / Dec (J2000)</th>
                  <th className="pr-2 font-normal">±</th>
                  <th className="pr-2 font-normal">Method</th>
                  <th className="pr-2 font-normal">Photos</th>
                  {obj.cls === 'fixed' && (
                    <>
                      <th className="pr-2 font-normal">Incl.</th>
                      <th className="pr-2 font-normal">From est.</th>
                    </>
                  )}
                  {ref && <th className="pr-2 font-normal">Error</th>}
                  <th className="font-normal" />
                </tr>
              </thead>
              <tbody>
                {sorted.map((o) => {
                  const ph = gallery.filter((p) => p.observationId === o.id);
                  const open = expanded === o.id;
                  const off = stats.offsets.get(o.id);
                  return (
                    <Fragment key={o.id}>
                      <tr
                        className={`border-t border-border ${selectedObservationId === o.id ? 'bg-accent/15' : ''}`}
                        data-testid="history-row"
                      >
                        <td className="py-1 pr-2">
                          <button
                            className="text-left hover:text-accent"
                            title="Set the scene clock to this observation"
                            onClick={() => {
                              selectObservation(obj.id, o.id);
                              setTime(Date.parse(o.time));
                            }}
                          >
                            <Time iso={o.time} ms={ms} />
                          </button>
                        </td>
                        <td className="pr-2">{siteName(o.siteId)}</td>
                        <td className="pr-2 font-mono whitespace-nowrap">
                          {formatRa(o.ra)} {formatDec(o.dec)}
                        </td>
                        <td className="pr-2 font-mono">{o.uncertainty}′</td>
                        <td className="pr-2">{methodLabel(o)}</td>
                        <td className="pr-2">
                          <div className="flex gap-1">
                            {ph.map((p) => (
                              <Thumb key={p.id} photo={p} size={28} onOpen={() => openPhoto(p)} />
                            ))}
                          </div>
                        </td>
                        {obj.cls === 'fixed' && (
                          <>
                            <td className="pr-2">
                              <input
                                type="checkbox"
                                aria-label="Include in estimate"
                                checked={o.includeInEstimate}
                                onChange={(e) => void setIncluded(o.id, e.target.checked)}
                              />
                            </td>
                            <td className="pr-2 font-mono whitespace-nowrap">
                              {off !== undefined ? formatSeparation(off) : '—'}{' '}
                              {stats.outliers.get(o.id) && <OutlierIcon />}
                            </td>
                          </>
                        )}
                        {ref && (
                          <td className="pr-2 font-mono whitespace-nowrap" data-testid="history-error">
                            {(() => {
                              const e = errOf(o);
                              return e === null ? '—' : formatSeparation(e);
                            })()}
                          </td>
                        )}
                        <td>
                          <button
                            className={btn}
                            aria-expanded={open}
                            onClick={() => setExpanded(open ? null : o.id)}
                          >
                            {open ? 'Less' : 'More'}
                          </button>
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={10}>
                            <ObservationDetails
                              obs={o}
                              photos={ph}
                              siteName={siteName(o.siteId)}
                              ms={ms}
                              onOpenPhoto={openPhoto}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Gallery">
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Gallery</h3>
        {gallery.length === 0 ? (
          <p className="text-sm text-muted">No photos.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {gallery.map((p, i) => (
              <Thumb key={p.id} photo={p} size={80} onOpen={() => setLightbox(i)} />
            ))}
          </div>
        )}
      </section>
    </>
  );

  return (
    <section aria-label={`Object ${obj.name}`} className="flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{obj.name}</h2>
          <span className="rounded border border-border px-1.5 text-xs text-muted">
            {classLabel(obj.cls)}
          </span>
          <div className="ml-auto flex gap-2">
            <button className={btn} onClick={() => setForm({ mode: 'new', objectId: obj.id })}>
              New observation
            </button>
            <ConfirmButton
              label="Delete object"
              onConfirm={() => {
                selectObject(null);
                void deleteObject(obj.id);
              }}
            />
            <button className={btn} onClick={() => selectObject(null)} aria-label="Close panel">
              ✕
            </button>
          </div>
        </div>
        <ReferenceHeader obj={obj} observations={sorted} />
        {obj.cls === 'satellite' && <StatusEditor key={`status-${obj.updatedAt}`} obj={obj} />}
        <NotesEditor key={obj.updatedAt} id={obj.id} notes={obj.notes} />
      </header>

      {obj.cls === 'fixed' && (
        <section aria-label="Estimate" className="rounded border border-border p-2 text-sm">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Estimate</h3>
          {est ? (
            <div className="flex flex-wrap gap-x-4 font-mono" data-testid="estimate">
              <span>RA {formatRa(est.ra)}</span>
              <span>Dec {formatDec(est.dec)}</span>
              <span>± {formatSeparation(est.uncertainty / 60)}</span>
              <span className="font-sans text-muted">
                {est.count} {est.count === 1 ? 'observation' : 'observations'} used
              </span>
              {estErr !== null && (
                <span data-testid="estimate-error">
                  <span className="font-sans text-muted">Error vs reference </span>
                  {formatSeparation(estErr)}
                </span>
              )}
            </div>
          ) : (
            <p className="text-muted">No observations included.</p>
          )}
        </section>
      )}

      {obj.cls === 'fixed' && ref && sorted.length > 0 && (
        <ConvergenceChart ref={ref} observations={sorted} />
      )}

      {obj.cls === 'satellite' ? (
        <SatelliteTabs obj={obj} observations={observationsBody} />
      ) : (
        observationsBody
      )}

      {lightbox !== null && gallery.length > 0 && (
        <Lightbox
          photos={gallery}
          index={Math.min(lightbox, gallery.length - 1)}
          onIndex={setLightbox}
          onClose={() => setLightbox(null)}
        />
      )}
    </section>
  );
}
