import { db, type Site } from './db';

export interface SiteInput {
  name: string;
  lat: number;
  lon: number;
  elevation: number;
  isDefault: boolean;
}

export function validateSite(input: SiteInput): string | null {
  if (!input.name.trim()) return 'Name is required.';
  if (!Number.isFinite(input.lat) || input.lat < -90 || input.lat > 90) return 'Latitude must be −90 to 90.';
  if (!Number.isFinite(input.lon) || input.lon < -180 || input.lon > 180)
    return 'Longitude must be −180 to 180.';
  if (!Number.isFinite(input.elevation)) return 'Elevation must be a number.';
  return null;
}

/** Create or update a site. Only one site can be the default. */
export async function saveSite(input: SiteInput, id?: string): Promise<string> {
  const now = new Date().toISOString();
  return db.transaction('rw', db.sites, async () => {
    if (input.isDefault) {
      await db.sites.filter((s) => s.isDefault && s.id !== id).modify({ isDefault: false, updatedAt: now });
    }
    const name = input.name.trim();
    if (id) {
      await db.sites.update(id, { ...input, name, updatedAt: now });
      return id;
    }
    const site: Site = { ...input, name, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
    await db.sites.add(site);
    return site.id;
  });
}

export async function deleteSite(id: string): Promise<void> {
  await db.sites.delete(id);
}
