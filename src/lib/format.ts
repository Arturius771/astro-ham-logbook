function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

/** Split a non-negative value into units/minutes/seconds, rounding seconds to `decimals`. */
function sexagesimal(value: number, decimals: number): [number, number, string] {
  const scale = 10 ** decimals;
  let total = Math.round(value * 3600 * scale);
  const units = Math.floor(total / (3600 * scale));
  total -= units * 3600 * scale;
  const minutes = Math.floor(total / (60 * scale));
  total -= minutes * 60 * scale;
  const secs = total / scale;
  const secStr = decimals > 0 ? secs.toFixed(decimals).padStart(3 + decimals, '0') : pad(secs);
  return [units, minutes, secStr];
}

/** Hours (any real) → "hh:mm:ss" wrapped to [0, 24). */
export function formatHours(hours: number, decimals = 0): string {
  const h = ((hours % 24) + 24) % 24;
  const [hh, mm, ss] = sexagesimal(h, decimals);
  return `${pad(hh % 24)}:${pad(mm)}:${ss}`;
}

/** RA in degrees → "hh:mm:ss.s". */
export function formatRa(raDeg: number, decimals = 1): string {
  return formatHours(raDeg / 15, decimals);
}

/** Dec in degrees → "±dd:mm:ss". Negative zero degrees keeps its sign. */
export function formatDec(decDeg: number, decimals = 0): string {
  const sign = decDeg < 0 || Object.is(decDeg, -0) ? '-' : '+';
  const [dd, mm, ss] = sexagesimal(Math.abs(decDeg), decimals);
  return `${sign}${pad(dd)}:${pad(mm)}:${ss}`;
}

/** UTC display: "YYYY-MM-DD HH:MM:SS UTC". */
export function formatUtc(date: Date): string {
  return `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

/** Local time for hover titles. */
export function formatLocal(date: Date): string {
  return date.toLocaleString(undefined, { hour12: false, timeZoneName: 'short' });
}
