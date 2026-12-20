import JSZip from 'jszip';
import {
  DEFAULT_STATUS,
  type Attachment,
  type Contact,
  type Downlink,
  type Observation,
  type OrbitSolution,
  type Photo,
  type Site,
  type SkyObject,
  type Tle,
} from '../db/db';

/** Photo record in data.json: blobs live in photos/ and are referenced by path. */
export type PhotoEntry = Omit<Photo, 'blob' | 'thumb'> & { file: string; thumbFile: string };

/** Attachment record in data.json: blobs live in files/; thumbFile is "" when there is no thumbnail. */
export type AttachmentEntry = Omit<Attachment, 'blob' | 'thumb'> & { file: string; thumbFile: string };

export interface BackupRecords {
  sites: Site[];
  objects: SkyObject[];
  observations: Observation[];
  photos: Photo[];
  orbits: OrbitSolution[];
  tles: Tle[];
  contacts: Contact[];
  downlinks: Downlink[];
  attachments: Attachment[];
}

export interface DataJson {
  schemaVersion: number;
  exportedAt: string;
  sites: Site[];
  objects: SkyObject[];
  observations: Observation[];
  photos: PhotoEntry[];
  orbits: OrbitSolution[];
  tles: Tle[];
  contacts: Contact[];
  downlinks: Downlink[];
  attachments: AttachmentEntry[];
}

/** File name inside files/: the id plus the original extension (kept to a safe set of characters). */
function attachmentPath(a: Pick<Attachment, 'id' | 'fileName'>): string {
  const ext = a.fileName.includes('.')
    ? a.fileName
        .split('.')
        .pop()!
        .replace(/[^A-Za-z0-9]/g, '')
    : '';
  return `files/${a.id}${ext ? `.${ext}` : ''}`;
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Build the backup zip: data.json, photos/ and files/. */
export async function buildBackup(
  records: BackupRecords,
  schemaVersion: number,
  exportedAt: string,
): Promise<Uint8Array> {
  const zip = new JSZip();
  const photos = zip.folder('photos')!;
  const files = zip.folder('files')!;
  const attachments: AttachmentEntry[] = [];
  for (const a of records.attachments) {
    const { blob, thumb, ...rest } = a;
    const file = attachmentPath(a);
    const thumbFile = thumb ? `files/${a.id}-thumb.jpg` : '';
    files.file(file.slice('files/'.length), await blob.arrayBuffer());
    if (thumb) files.file(thumbFile.slice('files/'.length), await thumb.arrayBuffer());
    attachments.push({ ...rest, file, thumbFile });
  }
  const entries: PhotoEntry[] = [];
  for (const p of records.photos) {
    const { blob, thumb, ...rest } = p;
    const file = `photos/${p.id}.${EXT[p.type] ?? 'bin'}`;
    const thumbFile = `photos/${p.id}-thumb.jpg`;
    photos.file(file.slice('photos/'.length), await blob.arrayBuffer());
    photos.file(thumbFile.slice('photos/'.length), await thumb.arrayBuffer());
    entries.push({ ...rest, file, thumbFile });
  }
  const data: DataJson = {
    schemaVersion,
    exportedAt,
    sites: records.sites,
    objects: records.objects,
    observations: records.observations,
    photos: entries,
    orbits: records.orbits,
    tles: records.tles,
    contacts: records.contacts,
    downlinks: records.downlinks,
    attachments,
  };
  zip.file('data.json', JSON.stringify(data, null, 1));
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
}

/** Read a backup zip back into records. Throws with a short message if it isn't a valid backup. */
export async function readBackup(
  data: Blob | ArrayBuffer | Uint8Array,
  maxSchemaVersion: number,
): Promise<{ schemaVersion: number; exportedAt: string; records: BackupRecords }> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new Error('Not a zip file.');
  }
  const json = zip.file('data.json');
  if (!json) throw new Error('data.json is missing.');
  const parsed = JSON.parse(await json.async('string')) as DataJson;
  if (typeof parsed.schemaVersion !== 'number') throw new Error('schemaVersion is missing.');
  if (parsed.schemaVersion > maxSchemaVersion)
    throw new Error('This backup is from a newer version of the app.');
  const photos: Photo[] = [];
  for (const e of parsed.photos ?? []) {
    const { file, thumbFile, ...rest } = e;
    const f = zip.file(file);
    const t = zip.file(thumbFile);
    if (!f || !t) throw new Error(`Photo file missing: ${file}`);
    photos.push({
      ...rest,
      blob: new Blob([await f.async('arraybuffer')], { type: e.type }),
      thumb: new Blob([await t.async('arraybuffer')], { type: 'image/jpeg' }),
    });
  }
  const attachments: Attachment[] = [];
  for (const e of parsed.attachments ?? []) {
    const { file, thumbFile, ...rest } = e;
    const f = zip.file(file);
    const t = thumbFile ? zip.file(thumbFile) : null;
    if (!f || (thumbFile && !t)) throw new Error(`File missing: ${file}`);
    attachments.push({
      ...rest,
      blob: new Blob([await f.async('arraybuffer')], { type: e.type }),
      thumb: t ? new Blob([await t.async('arraybuffer')], { type: 'image/jpeg' }) : null,
    });
  }
  return {
    schemaVersion: parsed.schemaVersion,
    exportedAt: parsed.exportedAt,
    records: {
      sites: parsed.sites ?? [],
      // Fields added in schema 3 get their defaults when reading older backups.
      // Fields added in schema 4 likewise.
      objects: (parsed.objects ?? []).map((o) => ({
        ...o,
        refKey: o.refKey ?? null,
        status: o.status ?? { ...DEFAULT_STATUS },
      })),
      observations: (parsed.observations ?? []).map((o) => ({
        ...o,
        revealedAt: o.revealedAt ?? null,
        editedAfterReveal: o.editedAfterReveal ?? false,
      })),
      photos,
      orbits: parsed.orbits ?? [],
      tles: parsed.tles ?? [],
      contacts: parsed.contacts ?? [],
      downlinks: parsed.downlinks ?? [],
      attachments,
    },
  };
}

/** Merge by ID: a record is taken from the backup when it is new or its updatedAt is newer. */
export function mergeById<T extends { id: string; updatedAt: string }>(
  existing: readonly T[],
  incoming: readonly T[],
): T[] {
  const have = new Map(existing.map((r) => [r.id, r]));
  return incoming.filter((r) => {
    const cur = have.get(r.id);
    return !cur || r.updatedAt > cur.updatedAt;
  });
}
