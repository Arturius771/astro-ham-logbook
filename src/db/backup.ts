import { db, SCHEMA_VERSION } from './db';
import { buildBackup, mergeById, readBackup, type BackupRecords } from '../lib/backup';

const LAST_EXPORT_KEY = 'ahl:lastExport';
const REMINDER_DAYS = 30;

export async function allRecords(): Promise<BackupRecords> {
  return db.transaction(
    'r',
    [
      db.sites,
      db.objects,
      db.observations,
      db.photos,
      db.orbits,
      db.tles,
      db.contacts,
      db.downlinks,
      db.attachments,
    ],
    async () => ({
      sites: await db.sites.toArray(),
      objects: await db.objects.toArray(),
      observations: await db.observations.toArray(),
      photos: await db.photos.toArray(),
      orbits: await db.orbits.toArray(),
      tles: await db.tles.toArray(),
      contacts: await db.contacts.toArray(),
      downlinks: await db.downlinks.toArray(),
      attachments: await db.attachments.toArray(),
    }),
  );
}

/** Build the backup and download it. */
export async function exportBackup(): Promise<void> {
  const now = new Date();
  const bytes = await buildBackup(await allRecords(), SCHEMA_VERSION, now.toISOString());
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `astro-ham-logbook-${now.toISOString().slice(0, 10)}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  localStorage.setItem(LAST_EXPORT_KEY, now.toISOString());
  window.dispatchEvent(new Event('ahl:exported'));
}

export function lastExport(): string | null {
  try {
    return localStorage.getItem(LAST_EXPORT_KEY);
  } catch {
    return null;
  }
}

/** True when there is data and no export within the last 30 days. */
export function backupOverdue(hasData: boolean, last: string | null, now = Date.now()): boolean {
  if (!hasData) return false;
  if (!last) return true;
  return now - Date.parse(last) > REMINDER_DAYS * 86_400_000;
}

export type ImportMode = 'merge' | 'replace';

/** Import a backup. Returns the number of records written. */
export async function importBackup(file: Blob, mode: ImportMode): Promise<number> {
  const { records } = await readBackup(file, SCHEMA_VERSION);
  const tables = [
    db.sites,
    db.objects,
    db.observations,
    db.photos,
    db.orbits,
    db.tles,
    db.contacts,
    db.downlinks,
    db.attachments,
  ] as const;
  return db.transaction('rw', tables, async () => {
    if (mode === 'replace') {
      for (const t of tables) await t.clear();
      await db.sites.bulkAdd(records.sites);
      await db.objects.bulkAdd(records.objects);
      await db.observations.bulkAdd(records.observations);
      await db.photos.bulkAdd(records.photos);
      await db.orbits.bulkAdd(records.orbits);
      await db.tles.bulkAdd(records.tles);
      await db.contacts.bulkAdd(records.contacts);
      await db.downlinks.bulkAdd(records.downlinks);
      await db.attachments.bulkAdd(records.attachments);
      return Object.values(records).reduce((n, list) => n + list.length, 0);
    }
    const sites = mergeById(await db.sites.toArray(), records.sites);
    const objects = mergeById(await db.objects.toArray(), records.objects);
    const observations = mergeById(await db.observations.toArray(), records.observations);
    const photos = mergeById(await db.photos.toArray(), records.photos);
    const orbits = mergeById(await db.orbits.toArray(), records.orbits);
    const tles = mergeById(await db.tles.toArray(), records.tles);
    const contacts = mergeById(await db.contacts.toArray(), records.contacts);
    const downlinks = mergeById(await db.downlinks.toArray(), records.downlinks);
    const attachments = mergeById(await db.attachments.toArray(), records.attachments);
    await db.sites.bulkPut(sites);
    await db.objects.bulkPut(objects);
    await db.observations.bulkPut(observations);
    await db.photos.bulkPut(photos);
    await db.orbits.bulkPut(orbits);
    await db.tles.bulkPut(tles);
    await db.contacts.bulkPut(contacts);
    await db.downlinks.bulkPut(downlinks);
    await db.attachments.bulkPut(attachments);
    // Keep a single default site: if the backup brought a newer default, clear the others.
    const defaults = (await db.sites.toArray()).filter((s) => s.isDefault);
    if (defaults.length > 1) {
      defaults.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      for (const s of defaults.slice(1)) await db.sites.update(s.id, { isDefault: false });
    }
    return [sites, objects, observations, photos, orbits, tles, contacts, downlinks, attachments].reduce(
      (n, list) => n + list.length,
      0,
    );
  });
}
