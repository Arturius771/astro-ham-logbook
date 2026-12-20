/** Maidenhead locator (6 characters) for latitude/longitude in degrees. */
export function toMaidenhead(lat: number, lon: number): string {
  if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) {
    throw new RangeError('Latitude or longitude out of range');
  }
  let x = Math.min(lon + 180, 360 - 1e-9);
  let y = Math.min(lat + 90, 180 - 1e-9);
  const A = 'A'.charCodeAt(0);
  const a = 'a'.charCodeAt(0);
  const f1 = String.fromCharCode(A + Math.floor(x / 20), A + Math.floor(y / 10));
  x %= 20;
  y %= 10;
  const f2 = `${Math.floor(x / 2)}${Math.floor(y)}`;
  x %= 2;
  y %= 1;
  const f3 = String.fromCharCode(a + Math.floor(x * 12), a + Math.floor(y * 24));
  return f1 + f2 + f3;
}

/** Size in degrees (lon, lat) of a locator of each length. */
const STEPS: Record<number, [number, number]> = {
  2: [20, 10],
  4: [2, 1],
  6: [2 / 24, 1 / 24],
  8: [2 / 240, 1 / 240],
};

/**
 * Parse a 2/4/6/8-character Maidenhead locator (case-insensitive) to the centre of its square.
 * Returns null for anything invalid.
 */
export function parseMaidenhead(text: string): { lat: number; lon: number; locator: string } | null {
  const s = text.trim();
  if (!/^[A-Ra-r]{2}(\d\d([A-Xa-x]{2}(\d\d)?)?)?$/.test(s)) return null;
  const u = s.toUpperCase();
  let lon = -180 + (u.charCodeAt(0) - 65) * 20;
  let lat = -90 + (u.charCodeAt(1) - 65) * 10;
  if (u.length >= 4) {
    lon += Number(u[2]) * 2;
    lat += Number(u[3]);
  }
  if (u.length >= 6) {
    lon += ((u.charCodeAt(4) - 65) * 2) / 24;
    lat += (u.charCodeAt(5) - 65) / 24;
  }
  if (u.length === 8) {
    lon += (Number(u[6]) * 2) / 240;
    lat += Number(u[7]) / 240;
  }
  const [dLon, dLat] = STEPS[u.length];
  const locator = u.slice(0, 4) + s.slice(4, 6).toLowerCase() + s.slice(6);
  return { lat: lat + dLat / 2, lon: lon + dLon / 2, locator };
}

/** Accepts 4, 6 or 8 characters (the contact form's rule). */
export function isContactLocator(text: string): boolean {
  const t = text.trim();
  return [4, 6, 8].includes(t.length) && parseMaidenhead(t) !== null;
}
