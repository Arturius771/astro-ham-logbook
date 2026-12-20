import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Attachment, type Contact, type QsoModeValue } from '../db/db';
import { PHOTO_TYPES } from '../db/observations';
import { saveContact, type NewFile } from '../db/radio';
import { greatCircle, parseLatLon } from '../lib/geo';
import { bandFor, PROP_MODES, QSL_VALUES, QSO_MODES } from '../lib/ham';
import { isContactLocator, parseMaidenhead, toMaidenhead } from '../lib/maidenhead';
import { useUi } from '../state/ui';
import { Field, fromInputTime, toInputTime } from './ObservationForm';
import { Thumb } from './photos';
import { fmtKm } from './radio';
import { btn, input } from './styles';

interface Draft {
  call: string;
  time: string;
  freq: string;
  mode: QsoModeValue;
  modeOther: string;
  rstSent: string;
  rstRcvd: string;
  location: string;
  name: string;
  qth: string;
  siteId: string;
  power: string;
  prop: string;
  satId: string;
  notes: string;
  qslSent: string;
  qslRcvd: string;
}

function locationText(c: Pick<Contact, 'grid' | 'lat' | 'lon'>): string {
  if (c.grid) return c.grid;
  if (c.lat !== null && c.lon !== null) return `${c.lat}, ${c.lon}`;
  return '';
}

function draftFrom(c: Contact | undefined, satId?: string): Draft {
  if (!c)
    return {
      call: '',
      time: '',
      freq: '',
      mode: 'SSB',
      modeOther: '',
      rstSent: '',
      rstRcvd: '',
      location: '',
      name: '',
      qth: '',
      siteId: '',
      power: '',
      prop: satId ? 'SAT' : '',
      satId: satId ?? '',
      notes: '',
      qslSent: '',
      qslRcvd: '',
    };
  return {
    call: c.call,
    time: toInputTime(c.timeOn, false),
    freq: c.freq === null ? '' : String(c.freq),
    mode: c.mode,
    modeOther: c.modeOther,
    rstSent: c.rstSent,
    rstRcvd: c.rstRcvd,
    location: locationText(c),
    name: c.name,
    qth: c.qth,
    siteId: c.siteId ?? '',
    power: c.power === null ? '' : String(c.power),
    prop: c.prop,
    satId: c.satId ?? '',
    notes: c.notes,
    qslSent: c.qslSent,
    qslRcvd: c.qslRcvd,
  };
}

/** Their location from the text: a 4/6/8-character locator or "lat, lon". */
function parseLocation(text: string): { grid: string; lat: number | null; lon: number | null } | null {
  const t = text.trim();
  if (isContactLocator(t)) return { grid: parseMaidenhead(t)!.locator, lat: null, lon: null };
  const ll = parseLatLon(t);
  return ll ? { grid: '', lat: ll.lat, lon: ll.lon } : null;
}

function FormBody({ editing, satId }: { editing?: Contact; satId?: string }) {
  const { setContactForm, selectContact, startPicking, picked } = useUi();
  const sites = useLiveQuery(() => db.sites.orderBy('name').toArray(), []);
  const sats = useLiveQuery(() => db.objects.where('cls').equals('satellite').sortBy('name'), []);
  const existing = useLiveQuery(
    () =>
      editing
        ? db.attachments.where('ownerId').equals(editing.id).toArray()
        : Promise.resolve([] as Attachment[]),
    [editing],
  );
  const [draft, setDraft] = useState<Draft>(() => draftFrom(editing, satId));
  const [newFiles, setNewFiles] = useState<NewFile[]>([]);
  const [removeIds, setRemoveIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  useEffect(() => {
    if (!draft.siteId && sites && sites.length > 0) {
      const def = sites.find((s) => s.isDefault) ?? sites[0];
      setDraft((d) => (d.siteId ? d : { ...d, siteId: def.id }));
    }
  }, [sites, draft.siteId]);

  // A point picked on the globe fills their location.
  useEffect(() => {
    if (picked) setDraft((d) => ({ ...d, location: `${picked.lat.toFixed(4)}, ${picked.lon.toFixed(4)}` }));
  }, [picked]);

  const close = () => setContactForm({ mode: 'closed' });
  const freq = Number(draft.freq);
  const band = draft.freq.trim() && freq > 0 ? bandFor(freq) : '';
  const loc = draft.location.trim() ? parseLocation(draft.location) : null;
  const site = sites?.find((s) => s.id === draft.siteId);
  const locPos = loc && (loc.lat !== null ? { lat: loc.lat, lon: loc.lon! } : parseMaidenhead(loc.grid)!);
  const path = locPos && site ? greatCircle(site.lat, site.lon, locPos.lat, locPos.lon) : null;

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const bad = [...files].filter((f) => !PHOTO_TYPES.includes(f.type));
    setError(bad.length ? `Not a JPEG, PNG or WebP image: ${bad.map((f) => f.name).join(', ')}` : null);
    const good = [...files].filter((f) => PHOTO_TYPES.includes(f.type));
    setNewFiles((p) => [...p, ...good.map((file) => ({ file, caption: '' }))]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fail = (msg: string) => setError(msg);
    const call = draft.call.trim().toUpperCase();
    if (!call) return fail('Callsign is required.');
    const time = fromInputTime(draft.time);
    if (!time) return fail('Time on is required.');
    if (!(freq > 0)) return fail('Frequency must be a positive number of MHz.');
    if (draft.mode === 'other' && !draft.modeOther.trim()) return fail('Describe the mode.');
    if (!loc) return fail('Their location: a 4, 6 or 8-character locator, or lat, lon.');
    if (!draft.siteId) return fail('My site is required.');
    const power = draft.power.trim() === '' ? null : Number(draft.power);
    if (power !== null && !(power >= 0)) return fail('Power must be a number of watts.');
    // An unchanged location keeps everything it had (an imported contact can have a locator and lat/lon).
    const keep = editing && draft.location === locationText(editing);
    time.setUTCMilliseconds(0);
    setSaving(true);
    try {
      const id = await saveContact(
        {
          call,
          timeOn: time.toISOString(),
          freq,
          band,
          mode: draft.mode,
          modeOther: draft.mode === 'other' ? draft.modeOther.trim() : '',
          rstSent: draft.rstSent.trim(),
          rstRcvd: draft.rstRcvd.trim(),
          grid: keep ? editing.grid : loc.grid,
          lat: keep ? editing.lat : loc.lat,
          lon: keep ? editing.lon : loc.lon,
          name: draft.name.trim(),
          qth: draft.qth.trim(),
          siteId: draft.siteId,
          power,
          prop: draft.prop,
          satId: draft.prop === 'SAT' && draft.satId ? draft.satId : null,
          satName: draft.prop === 'SAT' ? (editing?.satName ?? '') : '',
          notes: draft.notes,
          qslSent: draft.qslSent,
          qslRcvd: draft.qslRcvd,
        },
        { id: editing?.id, newFiles, removeFileIds: removeIds },
      );
      selectContact(id);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  if (!sites || !sats) return null;
  const kept = (existing ?? []).filter((p) => !removeIds.includes(p.id));
  const text = (k: keyof Draft, label: string, width = 'w-28', mono = false) => (
    <Field text={label}>
      <input
        className={`${input} ${width} ${mono ? 'font-mono' : ''}`}
        value={draft[k]}
        onChange={(e) => set(k, e.target.value)}
      />
    </Field>
  );
  const select = (k: keyof Draft, label: string, options: { value: string; label: string }[]) => (
    <Field text={label}>
      <select className={input} value={draft[k]} onChange={(e) => set(k, e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <form onSubmit={submit} aria-label="Contact" className="flex flex-col gap-3" noValidate>
      <h2 className="text-base font-semibold">{editing ? 'Edit contact' : 'New contact'}</h2>
      <div className="flex flex-wrap items-end gap-3">
        <Field text="Callsign">
          <input
            className={`${input} w-36 font-mono uppercase`}
            value={draft.call}
            onChange={(e) => set('call', e.target.value.toUpperCase())}
          />
        </Field>
        <Field text="Time on (UTC)">
          <input
            type="datetime-local"
            step={1}
            className={`${input} font-mono`}
            value={draft.time}
            onChange={(e) => set('time', e.target.value)}
          />
        </Field>
        <button
          type="button"
          className={btn}
          onClick={() => set('time', toInputTime(new Date().toISOString(), false))}
        >
          Now
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field
          text="Frequency (MHz)"
          extra={
            <span className="h-4 font-mono" data-testid="band">
              {draft.freq.trim() && (band || 'Out of band')}
            </span>
          }
        >
          <input
            className={`${input} w-32 font-mono`}
            inputMode="decimal"
            value={draft.freq}
            onChange={(e) => set('freq', e.target.value)}
          />
        </Field>
        {select(
          'mode',
          'Mode',
          QSO_MODES.map((m) => ({ value: m, label: m === 'other' ? 'Other' : m })),
        )}
        {draft.mode === 'other' && text('modeOther', 'Mode name', 'w-32')}
        {text('rstSent', 'RST sent', 'w-20', true)}
        {text('rstRcvd', 'RST rcvd', 'w-20', true)}
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <Field
          text="Their location"
          extra={
            <span className="h-4 font-mono" data-testid="location-preview">
              {draft.location.trim() &&
                (locPos
                  ? `${loc!.grid || toMaidenhead(locPos.lat, locPos.lon)} · ${locPos.lat.toFixed(3)}, ${locPos.lon.toFixed(3)}${
                      path ? ` · ${fmtKm(path.distanceKm)} at ${path.bearingDeg.toFixed(0)}°` : ''
                    }`
                  : 'Locator (4/6/8) or lat, lon')}
            </span>
          }
        >
          <input
            className={`${input} w-56 font-mono`}
            placeholder="IO63ui or 53.35, -6.29"
            value={draft.location}
            onChange={(e) => set('location', e.target.value)}
          />
        </Field>
        <button type="button" className={`${btn} mt-5`} onClick={startPicking}>
          Pick on globe
        </button>
        <Field text="My site">
          {sites.length === 0 ? (
            <span className="py-1 text-sm text-danger">Add a site in Settings first.</span>
          ) : (
            <select className={input} value={draft.siteId} onChange={(e) => set('siteId', e.target.value)}>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {text('name', 'Name', 'w-36')}
        {text('qth', 'QTH', 'w-40')}
        {text('power', 'Power (W)', 'w-20', true)}
        {select('prop', 'Propagation', PROP_MODES)}
        {draft.prop === 'SAT' && (
          <Field text="Via satellite">
            <select className={input} value={draft.satId} onChange={(e) => set('satId', e.target.value)}>
              <option value="">{editing?.satName ? `${editing.satName} (not linked)` : '—'}</option>
              {sats.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {select('qslSent', 'QSL sent', QSL_VALUES)}
        {select('qslRcvd', 'QSL rcvd', QSL_VALUES)}
      </div>
      <Field text="Notes">
        <textarea
          className={`${input} h-14`}
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
      </Field>
      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2 text-sm">
          <span className={btn}>Add photos</span>
          <input
            type="file"
            multiple
            accept={PHOTO_TYPES.join(',')}
            aria-label="Photos"
            className="sr-only"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <span className="text-xs text-muted">JPEG, PNG or WebP</span>
        </label>
        {(kept.length > 0 || newFiles.length > 0) && (
          <ul className="flex flex-col gap-1" aria-label="Photos to save">
            {kept.map((p) => (
              <li key={p.id} className="flex items-center gap-2 text-sm">
                <Thumb photo={p} size={32} />
                <span className="flex-1 truncate">{p.caption || p.fileName}</span>
                <button type="button" className={btn} onClick={() => setRemoveIds((r) => [...r, p.id])}>
                  Remove
                </button>
              </li>
            ))}
            {newFiles.map((p, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className="w-40 truncate">{p.file.name}</span>
                <input
                  className={`${input} flex-1`}
                  placeholder="Caption"
                  aria-label={`Caption for ${p.file.name}`}
                  value={p.caption}
                  onChange={(e) =>
                    setNewFiles((ps) => ps.map((q, j) => (j === i ? { ...q, caption: e.target.value } : q)))
                  }
                />
                <button
                  type="button"
                  className={btn}
                  onClick={() => setNewFiles((ps) => ps.filter((_, j) => j !== i))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={btn} disabled={saving}>
          Save
        </button>
        <button type="button" className={btn} onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** The contact form as a modal. Hidden (not closed) while a location is picked on the globe. */
export function ContactDialog() {
  const form = useUi((s) => s.contactForm);
  const picking = useUi((s) => s.picking);
  const setContactForm = useUi((s) => s.setContactForm);
  const editId = form.mode === 'edit' ? form.id : undefined;
  const editing = useLiveQuery(() => (editId ? db.contacts.get(editId) : undefined), [editId]);

  useEffect(() => {
    if (form.mode === 'closed' || picking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContactForm({ mode: 'closed' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [form.mode, picking, setContactForm]);

  if (form.mode === 'closed') return null;
  if (editId && !editing) return null;
  return (
    <div
      className={`fixed inset-0 z-40 flex items-start justify-center overflow-auto bg-bg/80 p-6 ${picking ? 'hidden' : ''}`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editing ? 'Edit contact' : 'New contact'}
        className="w-full max-w-3xl rounded border border-border bg-panel p-4"
      >
        <FormBody
          key={editId ?? 'new'}
          editing={editing}
          satId={form.mode === 'new' ? form.satId : undefined}
        />
      </div>
    </div>
  );
}

/** Band under the header while a contact's location is being picked on the globe. */
export function PickingBand() {
  const picking = useUi((s) => s.picking);
  const finishPicking = useUi((s) => s.finishPicking);
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finishPicking(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picking, finishPicking]);
  if (!picking) return null;
  return (
    <div
      role="status"
      className="flex items-center gap-3 border-b border-accent px-3 py-0.5 text-sm text-accent"
    >
      <span>Click the globe to set their location.</span>
      <button className="underline" onClick={() => finishPicking(null)}>
        Cancel
      </button>
    </div>
  );
}
