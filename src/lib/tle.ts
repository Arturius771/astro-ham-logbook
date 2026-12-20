import { alpha5ToNumber, propagate, twoline2satrec } from 'satellite.js';
import type { Vec3 } from './frames';
import { temeToJ2000 } from './orbit';

/** Two-line element sets pasted by the user (SPEC §8.3). */

export interface ParsedTle {
  name: string;
  line1: string;
  line2: string;
  /** NORAD catalogue number. */
  norad: number;
  /** UTC ISO 8601 with milliseconds. */
  epoch: string;
}

function checksumOk(line: string): boolean {
  if (!/^\d$/.test(line[68] ?? '')) return true; // no checksum digit given
  let sum = 0;
  for (const ch of line.slice(0, 68)) {
    if (ch >= '0' && ch <= '9') sum += Number(ch);
    else if (ch === '-') sum += 1;
  }
  return sum % 10 === Number(line[68]);
}

/** TLE epoch field "YYDDD.DDDDDDDD" → Date (UTC). Years 57–99 are 19xx. */
export function tleEpoch(field: string): Date {
  const yy = Number(field.slice(0, 2));
  const year = yy < 57 ? 2000 + yy : 1900 + yy;
  const day = Number(field.slice(2));
  return new Date(Date.UTC(year, 0, 1) + (day - 1) * 86_400_000);
}

/** Parse a pasted TLE: two lines, with an optional name line before them. Throws with a short message. */
export function parseTle(text: string): ParsedTle {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim());
  if (lines.length < 2 || lines.length > 3) throw new Error('Paste two lines, with an optional name line.');
  const [line1, line2] = lines.slice(-2).map((l) => l.trim());
  const name = lines.length === 3 ? lines[0].trim().replace(/^0 /, '') : '';
  if (!line1.startsWith('1 ') || !line2.startsWith('2 '))
    throw new Error('Lines must start with "1 " and "2 ".');
  if (line1.length < 64 || line2.length < 63) throw new Error('A TLE line is too short.');
  if (!checksumOk(line1) || !checksumOk(line2)) throw new Error('Checksum mismatch.');
  const norad = alpha5ToNumber(line1.slice(2, 7).trim());
  const norad2 = alpha5ToNumber(line2.slice(2, 7).trim());
  if (!Number.isFinite(norad) || norad !== norad2)
    throw new Error('Catalogue numbers on the two lines differ.');
  const satrec = twoline2satrec(line1, line2);
  if (satrec.error) throw new Error('SGP4 could not read this TLE.');
  const epoch = tleEpoch(line1.slice(18, 32).trim());
  if (!Number.isFinite(epoch.getTime())) throw new Error('Unreadable epoch.');
  return { name, line1, line2, norad, epoch: epoch.toISOString() };
}

/** SGP4 state at a time, converted from TEME to J2000. Null if SGP4 fails (e.g. decayed). */
export function tleStateJ2000(line1: string, line2: string, date: Date): { r: Vec3; v: Vec3 } | null {
  const satrec = twoline2satrec(line1, line2);
  const pv = propagate(satrec, date);
  if (!pv || typeof pv.position !== 'object' || typeof pv.velocity !== 'object') return null;
  const p = pv.position;
  const v = pv.velocity;
  return { r: temeToJ2000([p.x, p.y, p.z], date), v: temeToJ2000([v.x, v.y, v.z], date) };
}

/** The TLE whose epoch is nearest a time, with the gap in days; null when there are none. */
export function nearestTle<T extends { epoch: string }>(
  tles: readonly T[],
  at: string,
): { tle: T; gapDays: number } | null {
  const t = Date.parse(at);
  let best: { tle: T; gapDays: number } | null = null;
  for (const tle of tles) {
    const gapDays = Math.abs(Date.parse(tle.epoch) - t) / 86_400_000;
    if (!best || gapDays < best.gapDays) best = { tle, gapDays };
  }
  return best;
}

/** Above this gap between a solution epoch and the nearest TLE epoch, the comparison carries a warning. */
export const TLE_GAP_WARN_DAYS = 3;
