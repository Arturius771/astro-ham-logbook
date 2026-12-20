import { MakeTime, RotateVector, Rotation_EQD_EQJ, Vector } from 'astronomy-engine';
import { DEG, raDecToVector, vectorToRaDec } from './frames';

export type ParseResult = { ok: true; deg: number } | { ok: false; error: string };

const NUM = String.raw`\d+(?:\.\d*)?|\.\d+`;

/** Split "a:b:c" or "a b c" (1–3 parts). Returns null if the shape is wrong. */
function splitSexagesimal(text: string): number[] | null {
  const parts = text.split(/\s*:\s*|\s+/).filter((p) => p !== '');
  if (parts.length < 1 || parts.length > 3) return null;
  const re = new RegExp(`^(?:${NUM})$`);
  if (!parts.every((p) => re.test(p))) return null;
  const nums = parts.map(Number);
  // Minutes and seconds must be below 60; only the last part may carry decimals.
  for (let i = 1; i < nums.length; i++) if (nums[i] >= 60) return null;
  for (let i = 0; i < parts.length - 1; i++) if (parts[i].includes('.')) return null;
  return nums;
}

function fromParts(p: number[]): number {
  return p[0] + (p[1] ?? 0) / 60 + (p[2] ?? 0) / 3600;
}

/**
 * Parse right ascension. Accepts "hh:mm:ss.s", "hh mm ss", "12.5h", or degrees with "°" ("187.5°").
 * A bare decimal number is rejected because its unit is ambiguous.
 */
export function parseRa(input: string): ParseResult {
  const text = input.trim();
  if (!text) return { ok: false, error: 'RA is required.' };
  let deg: number;
  const hours = new RegExp(`^(${NUM})\\s*h$`, 'i').exec(text);
  const degrees = new RegExp(`^(${NUM})\\s*°$`).exec(text);
  if (hours) deg = Number(hours[1]) * 15;
  else if (degrees) deg = Number(degrees[1]);
  else if (/[:\s]/.test(text)) {
    const p = splitSexagesimal(text);
    if (!p) return { ok: false, error: 'RA format not recognised.' };
    deg = fromParts(p) * 15;
  } else {
    return { ok: false, error: 'Add a unit: hh:mm:ss, 12.5h or 187.5°.' };
  }
  if (!(deg >= 0 && deg < 360)) return { ok: false, error: 'RA must be 0 ≤ RA < 24h.' };
  return { ok: true, deg };
}

/**
 * Parse declination. Accepts "±dd:mm:ss", "±dd mm ss" or decimal degrees (optional "°").
 * The sign applies to the whole value, so "-00:30:00" is −0.5°.
 */
export function parseDec(input: string): ParseResult {
  const text = input.trim().replace(/^−/, '-');
  if (!text) return { ok: false, error: 'Dec is required.' };
  const m = /^([+-]?)\s*(.*?)\s*°?$/.exec(text)!;
  const sign = m[1] === '-' ? -1 : 1;
  const body = m[2];
  let abs: number;
  if (/[:\s]/.test(body)) {
    const p = splitSexagesimal(body);
    if (!p) return { ok: false, error: 'Dec format not recognised.' };
    abs = fromParts(p);
  } else if (new RegExp(`^(?:${NUM})$`).test(body)) {
    abs = Number(body);
  } else {
    return { ok: false, error: 'Dec format not recognised.' };
  }
  if (abs > 90) return { ok: false, error: 'Dec must be −90 to +90.' };
  return { ok: true, deg: sign * abs };
}

export type Equinox = 'J2000' | 'date';

/** Convert RA/Dec (degrees) referred to the true equator and equinox of date to J2000. */
export function ofDateToJ2000(raDeg: number, decDeg: number, date: Date): { ra: number; dec: number } {
  const t = MakeTime(date);
  const [x, y, z] = raDecToVector(raDeg, decDeg);
  const v = RotateVector(Rotation_EQD_EQJ(t), new Vector(x, y, z, t));
  return vectorToRaDec([v.x, v.y, v.z]);
}

/** Normalise user RA/Dec to J2000 degrees. */
export function toJ2000(
  raDeg: number,
  decDeg: number,
  equinox: Equinox,
  date: Date,
): { ra: number; dec: number } {
  return equinox === 'J2000' ? { ra: raDeg, dec: decDeg } : ofDateToJ2000(raDeg, decDeg, date);
}

/** Angular separation in degrees between two RA/Dec positions (Vincenty formula). */
export function separation(ra1: number, dec1: number, ra2: number, dec2: number): number {
  const dra = (ra2 - ra1) * DEG;
  const d1 = dec1 * DEG;
  const d2 = dec2 * DEG;
  const a = Math.cos(d2) * Math.sin(dra);
  const b = Math.cos(d1) * Math.sin(d2) - Math.sin(d1) * Math.cos(d2) * Math.cos(dra);
  const c = Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(dra);
  return Math.atan2(Math.hypot(a, b), c) / DEG;
}

/** Separation display: ″ below 1′, ′ below 1°, else °. */
export function formatSeparation(deg: number): string {
  if (deg < 1 / 60) return `${(deg * 3600).toFixed(1)}″`;
  if (deg < 1) return `${(deg * 60).toFixed(2)}′`;
  return `${deg.toFixed(3)}°`;
}
