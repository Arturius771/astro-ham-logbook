import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Attachment, type Downlink, type DownlinkMode } from '../db/db';
import { downlinkFileProblem, saveDownlink, type NewFile } from '../db/radio';
import { DOWNLINK_MODES } from '../lib/ham';
import { useUi } from '../state/ui';
import { Field, fromInputTime, toInputTime } from './ObservationForm';
import { fmtEpoch } from './satellite';
import { btn, input } from './styles';

interface Draft {
  objectId: string;
  aos: string;
  los: string;
  siteId: string;
  freq: string;
  mode: DownlinkMode;
  modeOther: string;
  equipment: string;
  snr: string;
  maxEl: string;
  notes: string;
  orbitId: string;
}

function draftFrom(d: Downlink | undefined, objectId?: string): Draft {
  if (!d)
    return {
      objectId: objectId ?? '',
      aos: '',
      los: '',
      siteId: '',
      freq: '',
      mode: 'telemetry',
      modeOther: '',
      equipment: '',
      snr: '',
      maxEl: '',
      notes: '',
      orbitId: '',
    };
  return {
    objectId: d.objectId,
    aos: toInputTime(d.aos, false),
    los: d.los ? toInputTime(d.los, false) : '',
    siteId: d.siteId,
    freq: String(d.freq),
    mode: d.mode,
    modeOther: d.modeOther,
    equipment: d.equipment,
    snr: d.snr === null ? '' : String(d.snr),
    maxEl: d.maxEl === null ? '' : String(d.maxEl),
    notes: d.notes,
    orbitId: d.orbitId ?? '',
  };
}

const fmtSize = (b: number) => `${(b / 1048576).toFixed(1)} MB`;

function FormBody({ editing, objectId }: { editing?: Downlink; objectId?: string }) {
  const setDownlinkForm = useUi((s) => s.setDownlinkForm);
  const selectObject = useUi((s) => s.selectObject);
  const sites = useLiveQuery(() => db.sites.orderBy('name').toArray(), []);
  const sats = useLiveQuery(() => db.objects.where('cls').equals('satellite').sortBy('name'), []);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(editing, objectId));
  const orbits = useLiveQuery(
    () => (draft.objectId ? db.orbits.where('objectId').equals(draft.objectId).sortBy('epoch') : []),
    [draft.objectId],
  );
  const existing = useLiveQuery(
    () =>
      editing
        ? db.attachments.where('ownerId').equals(editing.id).toArray()
        : Promise.resolve([] as Attachment[]),
    [editing],
  );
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

  const close = () => setDownlinkForm({ mode: 'closed' });

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const problems = [...files].map(downlinkFileProblem).filter((p): p is string => p !== null);
    setError(problems.length ? problems.join(' ') : null);
    const good = [...files].filter((f) => downlinkFileProblem(f) === null);
    setNewFiles((p) => [...p, ...good.map((file) => ({ file, caption: '' }))]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fail = (msg: string) => setError(msg);
    if (!draft.objectId) return fail('Choose a satellite.');
    const aos = fromInputTime(draft.aos);
    if (!aos) return fail('AOS is required.');
    const los = draft.los ? fromInputTime(draft.los) : null;
    if (los && los < aos) return fail('LOS is before AOS.');
    if (!draft.siteId) return fail('Site is required.');
    const freq = Number(draft.freq);
    if (!(freq > 0)) return fail('Frequency must be a positive number of MHz.');
    if (draft.mode === 'other' && !draft.modeOther.trim()) return fail('Describe the mode or content.');
    const opt = (v: string) => (v.trim() === '' ? null : Number(v));
    const snr = opt(draft.snr);
    const maxEl = opt(draft.maxEl);
    if (snr !== null && !Number.isFinite(snr)) return fail('SNR must be a number of dB.');
    if (maxEl !== null && !(maxEl >= 0 && maxEl <= 90)) return fail('Max elevation must be 0–90°.');
    aos.setUTCMilliseconds(0);
    los?.setUTCMilliseconds(0);
    setSaving(true);
    try {
      await saveDownlink(
        {
          objectId: draft.objectId,
          aos: aos.toISOString(),
          los: los ? los.toISOString() : null,
          siteId: draft.siteId,
          freq,
          mode: draft.mode,
          modeOther: draft.mode === 'other' ? draft.modeOther.trim() : '',
          equipment: draft.equipment.trim(),
          snr,
          maxEl,
          notes: draft.notes,
          orbitId: draft.orbitId || null,
        },
        { id: editing?.id, newFiles, removeFileIds: removeIds },
      );
      selectObject(draft.objectId);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  if (!sites || !sats) return null;
  const kept = (existing ?? []).filter((p) => !removeIds.includes(p.id));
  const text = (k: keyof Draft, label: string, width = 'w-28') => (
    <Field text={label}>
      <input className={`${input} ${width}`} value={draft[k]} onChange={(e) => set(k, e.target.value)} />
    </Field>
  );

  return (
    <form onSubmit={submit} aria-label="Downlink" className="flex flex-col gap-3" noValidate>
      <h2 className="text-base font-semibold">{editing ? 'Edit downlink' : 'New downlink'}</h2>
      <div className="flex flex-wrap items-end gap-3">
        <Field text="Satellite">
          {sats.length === 0 ? (
            <span className="py-1 text-sm text-danger">Create a Satellite-class object first.</span>
          ) : (
            <select
              className={`${input} w-48`}
              value={draft.objectId}
              onChange={(e) => setDraft((d) => ({ ...d, objectId: e.target.value, orbitId: '' }))}
            >
              <option value="">Choose…</option>
              {sats.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field text="AOS (UTC)">
          <input
            type="datetime-local"
            step={1}
            className={`${input} font-mono`}
            value={draft.aos}
            onChange={(e) => set('aos', e.target.value)}
          />
        </Field>
        <button
          type="button"
          className={btn}
          onClick={() => set('aos', toInputTime(new Date().toISOString(), false))}
        >
          Now
        </button>
        <Field text="LOS (UTC)">
          <input
            type="datetime-local"
            step={1}
            className={`${input} font-mono`}
            value={draft.los}
            onChange={(e) => set('los', e.target.value)}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field text="Site">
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
        {text('freq', 'Frequency (MHz)', 'w-32 font-mono')}
        <Field text="Mode/content">
          <select
            className={input}
            value={draft.mode}
            onChange={(e) => set('mode', e.target.value as DownlinkMode)}
          >
            {DOWNLINK_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        {draft.mode === 'other' && text('modeOther', 'Describe', 'w-36')}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {text('equipment', 'Equipment', 'w-48')}
        {text('snr', 'SNR (dB)', 'w-20 font-mono')}
        {text('maxEl', 'Max elevation (°)', 'w-20 font-mono')}
        <Field text="Orbit solution">
          <select className={input} value={draft.orbitId} onChange={(e) => set('orbitId', e.target.value)}>
            <option value="">—</option>
            {(orbits ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                valid at {fmtEpoch(o.epoch)}
              </option>
            ))}
          </select>
        </Field>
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
          <span className={btn}>Add files</span>
          <input
            type="file"
            multiple
            aria-label="Files"
            className="sr-only"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <span className="text-xs text-muted">Images, text/CSV, audio; up to 50 MB each</span>
        </label>
        {(kept.length > 0 || newFiles.length > 0) && (
          <ul className="flex flex-col gap-1" aria-label="Files to save">
            {kept.map((f) => (
              <li key={f.id} className="flex items-center gap-2 text-sm">
                <span className="flex-1 truncate font-mono">{f.fileName}</span>
                <button type="button" className={btn} onClick={() => setRemoveIds((r) => [...r, f.id])}>
                  Remove
                </button>
              </li>
            ))}
            {newFiles.map((f, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className="w-48 truncate font-mono">{f.file.name}</span>
                <span className="text-xs text-muted">{fmtSize(f.file.size)}</span>
                <input
                  className={`${input} flex-1`}
                  placeholder="Caption"
                  aria-label={`Caption for ${f.file.name}`}
                  value={f.caption}
                  onChange={(e) =>
                    setNewFiles((fs) => fs.map((q, j) => (j === i ? { ...q, caption: e.target.value } : q)))
                  }
                />
                <button
                  type="button"
                  className={btn}
                  onClick={() => setNewFiles((fs) => fs.filter((_, j) => j !== i))}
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

export function DownlinkDialog() {
  const form = useUi((s) => s.downlinkForm);
  const setDownlinkForm = useUi((s) => s.setDownlinkForm);
  const editId = form.mode === 'edit' ? form.id : undefined;
  const editing = useLiveQuery(() => (editId ? db.downlinks.get(editId) : undefined), [editId]);

  useEffect(() => {
    if (form.mode === 'closed') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDownlinkForm({ mode: 'closed' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [form.mode, setDownlinkForm]);

  if (form.mode === 'closed') return null;
  if (editId && !editing) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-auto bg-bg/80 p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editing ? 'Edit downlink' : 'New downlink'}
        className="w-full max-w-3xl rounded border border-border bg-panel p-4"
      >
        <FormBody
          key={editId ?? 'new'}
          editing={editing}
          objectId={form.mode === 'new' ? form.objectId : undefined}
        />
      </div>
    </div>
  );
}
