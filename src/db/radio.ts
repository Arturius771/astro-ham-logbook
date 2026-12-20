import { db, type Attachment, type Contact, type Downlink } from './db';
import { makeThumbnail } from './observations';
import { fileKind, MAX_FILE_BYTES } from '../lib/ham';
import { parseMaidenhead, toMaidenhead } from '../lib/maidenhead';
import type { AdifContact, ExportContact } from '../lib/adif';

const STATION_CALL_KEY = 'ahl:stationCall';

/** Station callsign (Settings), used for ADIF export. */
export function stationCall(): string {
  try {
    return localStorage.getItem(STATION_CALL_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setStationCall(call: string): void {
  localStorage.setItem(STATION_CALL_KEY, call.trim().toUpperCase());
}

/** Where a contact's pin goes: its lat/lon, else the centre of its locator, else null (not pinned). */
export function contactPosition(
  c: Pick<Contact, 'lat' | 'lon' | 'grid'>,
): { lat: number; lon: number } | null {
  if (c.lat !== null && c.lon !== null) return { lat: c.lat, lon: c.lon };
  if (c.grid) {
    const p = parseMaidenhead(c.grid);
    if (p) return { lat: p.lat, lon: p.lon };
  }
  return null;
}

/** Locator to show for a contact: the given one, else computed from lat/lon. */
export function contactLocator(c: Pick<Contact, 'lat' | 'lon' | 'grid'>): string {
  if (c.grid) return c.grid;
  if (c.lat !== null && c.lon !== null) return toMaidenhead(c.lat, c.lon);
  return '';
}

export type ContactInput = Omit<Contact, 'id' | 'createdAt' | 'updatedAt'>;

export interface NewFile {
  file: File;
  caption: string;
}

async function toAttachments(
  ownerKind: Attachment['ownerKind'],
  ownerId: string,
  files: NewFile[],
  now: string,
): Promise<Attachment[]> {
  const out: Attachment[] = [];
  for (const f of files) {
    const image = fileKind(f.file.type, f.file.name) === 'image';
    out.push({
      id: crypto.randomUUID(),
      ownerKind,
      ownerId,
      fileName: f.file.name,
      type: f.file.type,
      size: f.file.size,
      blob: f.file,
      thumb: image ? await makeThumbnail(f.file) : null,
      caption: f.caption,
      createdAt: now,
      updatedAt: now,
    });
  }
  return out;
}

export async function saveContact(
  input: ContactInput,
  opts: { id?: string; newFiles: NewFile[]; removeFileIds: string[] },
): Promise<string> {
  const now = new Date().toISOString();
  const id = opts.id ?? crypto.randomUUID();
  const files = await toAttachments('contact', id, opts.newFiles, now);
  await db.transaction('rw', db.contacts, db.attachments, async () => {
    if (opts.id) await db.contacts.update(id, { ...input, updatedAt: now });
    else await db.contacts.add({ ...input, id, createdAt: now, updatedAt: now });
    await db.attachments.bulkDelete(opts.removeFileIds);
    await db.attachments.bulkAdd(files);
  });
  return id;
}

export async function deleteContact(id: string): Promise<void> {
  await db.transaction('rw', db.contacts, db.attachments, async () => {
    await db.attachments.where('ownerId').equals(id).delete();
    await db.contacts.delete(id);
  });
}

/**
 * Add imported ADIF rows. SAT_NAME is linked to a Satellite-class object of the same name (case-insensitive).
 * My site is the default site. Returns the number added.
 */
export async function importContacts(rows: AdifContact[]): Promise<number> {
  const now = new Date().toISOString();
  return db.transaction('rw', db.contacts, db.objects, db.sites, async () => {
    const site = await db.sites.filter((s) => s.isDefault).first();
    const sats = await db.objects.where('cls').equals('satellite').toArray();
    const satBy = new Map(sats.map((s) => [s.name.toLowerCase(), s.id]));
    const recs: Contact[] = rows.map((r) => ({
      ...r,
      id: crypto.randomUUID(),
      siteId: site?.id ?? null,
      satId: r.satName ? (satBy.get(r.satName.toLowerCase()) ?? null) : null,
      createdAt: now,
      updatedAt: now,
    }));
    await db.contacts.bulkAdd(recs);
    return recs.length;
  });
}

/** Contacts ready for ADIF export: satellite names and MY_GRIDSQUARE filled in. */
export async function exportContacts(contacts: Contact[]): Promise<ExportContact[]> {
  const sites = new Map((await db.sites.toArray()).map((s) => [s.id, s]));
  const sats = new Map(
    (await db.objects.where('cls').equals('satellite').toArray()).map((o) => [o.id, o.name]),
  );
  return contacts.map((c) => {
    const site = c.siteId ? sites.get(c.siteId) : undefined;
    return {
      ...c,
      satNameOut: (c.satId && sats.get(c.satId)) || c.satName,
      myGrid: site ? toMaidenhead(site.lat, site.lon) : '',
    };
  });
}

/** A short message when a file can't be attached to a downlink, else null. */
export function downlinkFileProblem(file: File): string | null {
  if (file.size > MAX_FILE_BYTES) return `${file.name} is larger than 50 MB.`;
  if (!fileKind(file.type, file.name)) return `${file.name}: only images, text/CSV and audio files.`;
  return null;
}

export type DownlinkInput = Omit<Downlink, 'id' | 'createdAt' | 'updatedAt'>;

export async function saveDownlink(
  input: DownlinkInput,
  opts: { id?: string; newFiles: NewFile[]; removeFileIds: string[] },
): Promise<string> {
  for (const f of opts.newFiles) {
    const p = downlinkFileProblem(f.file);
    if (p) throw new Error(p);
  }
  const now = new Date().toISOString();
  const id = opts.id ?? crypto.randomUUID();
  const files = await toAttachments('downlink', id, opts.newFiles, now);
  await db.transaction('rw', db.downlinks, db.attachments, async () => {
    if (opts.id) await db.downlinks.update(id, { ...input, updatedAt: now });
    else await db.downlinks.add({ ...input, id, createdAt: now, updatedAt: now });
    await db.attachments.bulkDelete(opts.removeFileIds);
    await db.attachments.bulkAdd(files);
  });
  return id;
}

export async function deleteDownlink(id: string): Promise<void> {
  await db.transaction('rw', db.downlinks, db.attachments, async () => {
    await db.attachments.where('ownerId').equals(id).delete();
    await db.downlinks.delete(id);
  });
}

export async function setAttachmentCaption(id: string, caption: string): Promise<void> {
  await db.attachments.update(id, { caption, updatedAt: new Date().toISOString() });
}
