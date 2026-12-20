import { Body, Equator, EquatorFromVector, GeoVector, Observer } from 'astronomy-engine';
import { separation } from './angles';
import { DEG } from './frames';

/** Reference catalogue (SPEC §7.1): bundled stars and deep-sky objects, plus solar-system bodies. */

export type RefKind = 'star' | 'dso' | 'body';

export interface RefEntry {
  /** Stable key stored on linked objects, e.g. "star:HIP 91262", "dso:NGC 224", "body:Jupiter". */
  key: string;
  kind: RefKind;
  /** Display name: proper/common name or the main ID. */
  name: string;
  /** Other identifiers, for search and display. */
  ids: string[];
  mag: number | null;
  /** J2000 position at epoch 2000, degrees (NaN for bodies). */
  ra: number;
  dec: number;
  /** Proper motion, mas/yr: μα·cos δ and μδ (stars only). */
  pmra: number;
  pmdec: number;
}

export interface StarsJson {
  fields: string[];
  rows: [number, number, number, number, number, number, number, number, string, string, string][];
}

export interface DsoJson {
  fields: string[];
  rows: [string, string, number, number, number | null, number, string][];
}

export interface Catalogue {
  entries: RefEntry[];
  byKey: Map<string, RefEntry>;
}

export const BODIES = [
  Body.Sun,
  Body.Moon,
  Body.Mercury,
  Body.Venus,
  Body.Mars,
  Body.Jupiter,
  Body.Saturn,
  Body.Uranus,
  Body.Neptune,
] as const;

export function buildCatalogue(stars: StarsJson, dso: DsoJson): Catalogue {
  const entries: RefEntry[] = [];
  for (const [ra, dec, mag, pmra, pmdec, hip, hd, hr, proper, bayer, flam] of stars.rows) {
    const ids = [hip && `HIP ${hip}`, hd && `HD ${hd}`, hr && `HR ${hr}`, bayer, flam].filter(
      (x): x is string => !!x,
    );
    if (ids.length === 0) continue;
    const name = proper || ids.find((i) => !/^(HIP|HD|HR) /.test(i)) || ids[0];
    entries.push({
      key: `star:${ids[0]}`,
      kind: 'star',
      name,
      ids: ids.filter((i) => i !== name),
      mag,
      ra,
      dec,
      pmra,
      pmdec,
    });
  }
  for (const [id, , ra, dec, mag, messier, common] of dso.rows) {
    const commons = common
      ? common
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const name = messier ? `M${messier}` : id;
    const ids = [messier ? id : '', ...commons].filter(Boolean);
    entries.push({ key: `dso:${id}`, kind: 'dso', name, ids, mag, ra, dec, pmra: 0, pmdec: 0 });
  }
  for (const b of BODIES)
    entries.push({
      key: `body:${b}`,
      kind: 'body',
      name: b,
      ids: [],
      mag: null,
      ra: NaN,
      dec: NaN,
      pmra: 0,
      pmdec: 0,
    });
  return { entries, byKey: new Map(entries.map((e) => [e.key, e])) };
}

/** "NGC 0224" / "ngc224" / "M 31" → "ngc224" / "m31". */
export function normaliseId(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/([a-z])0+(\d)/g, '$1$2');
}

/** Which catalogue kinds an object class can link to. Satellites link to a NORAD number instead. */
export function kindsForClass(cls: string): RefKind[] {
  if (cls === 'fixed') return ['star', 'dso'];
  if (cls === 'moving') return ['body'];
  return [];
}

/** Search by name or ID. Exact matches first, then prefixes, then substrings; brighter first. */
export function searchCatalogue(
  cat: Catalogue,
  query: string,
  opts: { limit?: number; kinds?: RefKind[] } = {},
): RefEntry[] {
  const q = normaliseId(query);
  if (!q) return [];
  const limit = opts.limit ?? 8;
  const scored: [number, RefEntry][] = [];
  for (const e of cat.entries) {
    if (opts.kinds && !opts.kinds.includes(e.kind)) continue;
    let best = 9;
    for (const t of [e.name, ...e.ids]) {
      const n = normaliseId(t);
      if (n === q) best = 0;
      else if (best > 1 && n.startsWith(q)) best = 1;
      else if (best > 2 && q.length >= 3 && n.includes(q)) best = 2;
      if (best === 0) break;
    }
    if (best < 9) scored.push([best, e]);
  }
  scored.sort((a, b) => a[0] - b[0] || (a[1].mag ?? 99) - (b[1].mag ?? 99));
  return scored.slice(0, limit).map((s) => s[1]);
}

/** Display line: name plus up to two other IDs. */
export function refLabel(e: RefEntry): string {
  return [e.name, ...e.ids.slice(0, 2)].join(' · ');
}

const J2000_MS = Date.UTC(2000, 0, 1, 12);
const YEAR_MS = 365.25 * 86_400_000;

/** Star position with proper motion applied linearly from epoch 2000 to `date` (J2000 frame). */
export function starAt(e: Pick<RefEntry, 'ra' | 'dec' | 'pmra' | 'pmdec'>, date: Date) {
  const years = (date.getTime() - J2000_MS) / YEAR_MS;
  const dec = e.dec + (e.pmdec * years) / 3.6e6;
  const cosd = Math.cos(e.dec * DEG);
  let ra = e.ra + (cosd > 1e-9 ? (e.pmra * years) / 3.6e6 / cosd : 0);
  ra = ((ra % 360) + 360) % 360;
  return { ra, dec };
}

export interface SiteLike {
  lat: number;
  lon: number;
  elevation: number;
}

/**
 * Solar-system body, J2000 RA/Dec in degrees, corrected for light time and aberration.
 * Topocentric when a site is given (the Moon's parallax is up to ~1°), else geocentric.
 */
export function bodyAt(body: string, date: Date, site?: SiteLike | null) {
  const b = body as Body;
  const eq = site
    ? Equator(b, date, new Observer(site.lat, site.lon, site.elevation), false, true)
    : EquatorFromVector(GeoVector(b, date, true));
  return { ra: eq.ra * 15, dec: eq.dec };
}

/** Reference position of an entry at a time (and site, for bodies). J2000 degrees. */
export function refPosition(e: RefEntry, date: Date, site?: SiteLike | null) {
  if (e.kind === 'body') return bodyAt(e.name, date, site);
  if (e.kind === 'star') return starAt(e, date);
  return { ra: e.ra, dec: e.dec };
}

/** Up to `n` stars/deep-sky objects within `maxDeg` of a position, nearest first. */
export function nearbyEntries(
  cat: Catalogue,
  ra: number,
  dec: number,
  date: Date,
  maxDeg = 2,
  n = 3,
): RefEntry[] {
  const hits: [number, RefEntry][] = [];
  const cosd = Math.cos(dec * DEG);
  for (const e of cat.entries) {
    if (e.kind === 'body') continue;
    // Cheap box test before the exact separation.
    if (Math.abs(e.dec - dec) > maxDeg + 0.1) continue;
    const dra = Math.abs(((e.ra - ra + 540) % 360) - 180) * cosd;
    if (cosd > 0.05 && dra > maxDeg + 0.1) continue;
    const p = refPosition(e, date);
    const s = separation(ra, dec, p.ra, p.dec);
    if (s <= maxDeg) hits.push([s, e]);
  }
  hits.sort((a, b) => a[0] - b[0]);
  return hits.slice(0, n).map((h) => h[1]);
}
