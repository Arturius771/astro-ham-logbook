import { db, type Conditions, type Method, type ObjectClass, type Observation, type Photo } from './db';
import type { Equinox } from '../lib/angles';

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const THUMB_SIZE = 320;

export interface ObservationInput {
  objectId: string;
  time: string;
  siteId: string;
  raText: string;
  decText: string;
  equinox: Equinox;
  ra: number;
  dec: number;
  uncertainty: number;
  method: Method;
  methodOther: string;
  instrument: string;
  conditions: Conditions;
  notes: string;
  includeInEstimate: boolean;
}

export interface NewPhoto {
  file: File;
  caption: string;
}

/** Find an object by name, case-insensitively. */
export async function findObjectByName(name: string) {
  const n = name.trim().toLowerCase();
  return db.objects.filter((o) => o.name.toLowerCase() === n).first();
}

export async function createObject(name: string, cls: ObjectClass): Promise<string> {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await db.objects.add({ id, name: name.trim(), cls, notes: '', createdAt: now, updatedAt: now });
  return id;
}

export async function updateObjectNotes(id: string, notes: string): Promise<void> {
  await db.objects.update(id, { notes, updatedAt: new Date().toISOString() });
}

export async function deleteObject(id: string): Promise<void> {
  await db.transaction('rw', db.objects, db.observations, db.photos, async () => {
    await db.photos.where('objectId').equals(id).delete();
    await db.observations.where('objectId').equals(id).delete();
    await db.objects.delete(id);
  });
}

/** The uncertainty last used with this method, if any. */
export async function lastUncertaintyFor(method: Method): Promise<number | undefined> {
  const obs = await db.observations.where('method').equals(method).toArray();
  if (obs.length === 0) return undefined;
  obs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return obs[0].uncertainty;
}

/** A JPEG thumbnail, about 320 px on the long side. */
export async function makeThumbnail(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, THUMB_SIZE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Thumbnail failed'))), 'image/jpeg', 0.85),
  );
}

/**
 * Create or update an observation, adding new photos and removing the listed ones.
 * Thumbnails are made before the transaction (IndexedDB transactions can't await other work).
 */
export async function saveObservation(
  input: ObservationInput,
  opts: { id?: string; planning: boolean; newPhotos: NewPhoto[]; removePhotoIds: string[] },
): Promise<string> {
  const now = new Date().toISOString();
  const id = opts.id ?? crypto.randomUUID();
  const photos: Photo[] = [];
  for (const p of opts.newPhotos) {
    photos.push({
      id: crypto.randomUUID(),
      observationId: id,
      objectId: input.objectId,
      fileName: p.file.name,
      type: p.file.type,
      blob: p.file,
      thumb: await makeThumbnail(p.file),
      caption: p.caption,
      createdAt: now,
      updatedAt: now,
    });
  }
  await db.transaction('rw', db.observations, db.photos, async () => {
    if (opts.id) {
      await db.observations.update(id, { ...input, updatedAt: now });
      await db.photos.where('observationId').equals(id).modify({ objectId: input.objectId });
    } else {
      const obs: Observation = {
        ...input,
        id,
        loggedInPlanningMode: opts.planning,
        createdAt: now,
        updatedAt: now,
      };
      await db.observations.add(obs);
    }
    await db.photos.bulkDelete(opts.removePhotoIds);
    await db.photos.bulkAdd(photos);
  });
  return id;
}

export async function setIncluded(id: string, includeInEstimate: boolean): Promise<void> {
  await db.observations.update(id, { includeInEstimate, updatedAt: new Date().toISOString() });
}

export async function deleteObservation(id: string): Promise<void> {
  await db.transaction('rw', db.observations, db.photos, async () => {
    await db.photos.where('observationId').equals(id).delete();
    await db.observations.delete(id);
  });
}

export async function setPhotoCaption(id: string, caption: string): Promise<void> {
  await db.photos.update(id, { caption, updatedAt: new Date().toISOString() });
}
