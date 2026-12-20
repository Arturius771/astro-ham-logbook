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
