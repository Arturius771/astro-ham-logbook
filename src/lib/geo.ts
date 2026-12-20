import { DEG } from './frames';

/** Mean Earth radius, km. Distances are on a sphere. */
export const EARTH_RADIUS_KM = 6371.0088;

/** Great-circle distance (km) and initial bearing (degrees from true north, 0–360) from point 1 to point 2. */
export function greatCircle(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): { distanceKm: number; bearingDeg: number } {
  const φ1 = lat1 * DEG;
  const φ2 = lat2 * DEG;
  const Δλ = (lon2 - lon1) * DEG;
  // Vincenty form of the central angle: well conditioned for short and antipodal paths.
  const y = Math.hypot(
    Math.cos(φ2) * Math.sin(Δλ),
    Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ),
  );
  const x = Math.sin(φ1) * Math.sin(φ2) + Math.cos(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const angle = Math.atan2(y, x);
  const b = Math.atan2(
    Math.sin(Δλ) * Math.cos(φ2),
    Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ),
  );
  return { distanceKm: angle * EARTH_RADIUS_KM, bearingDeg: (((b / DEG) % 360) + 360) % 360 };
}

/**
 * Parse "lat, lon" in decimal degrees (N and E positive; a trailing N/S/E/W letter is also accepted).
 * Returns null when it isn't a valid pair.
 */
export function parseLatLon(text: string): { lat: number; lon: number } | null {
  const parts = text
    .trim()
    .split(/[\s,;]+/)
    .filter(Boolean);
  if (parts.length !== 2) return null;
  const one = (p: string, pos: string, neg: string): number | null => {
    const m = p.match(/^([+-]?\d+(?:\.\d+)?)°?([A-Za-z])?$/);
    if (!m) return null;
    let v = Number(m[1]);
    const h = m[2]?.toUpperCase();
    if (h && h !== pos && h !== neg) return null;
    if (h === neg) v = -Math.abs(v);
    return v;
  };
  const lat = one(parts[0], 'N', 'S');
  const lon = one(parts[1], 'E', 'W');
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}
