import { SiderealTime } from 'astronomy-engine';

export type Vec3 = [number, number, number];

export const DEG = Math.PI / 180;

/** Unit vector in the world frame (equatorial J2000, +Z = NCP, +X = RA 0h) for RA/Dec in degrees. */
export function raDecToVector(raDeg: number, decDeg: number): Vec3 {
  const a = raDeg * DEG;
  const d = decDeg * DEG;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

/** Inverse of raDecToVector. RA in [0, 360), Dec in [-90, 90]. */
export function vectorToRaDec(v: Vec3): { ra: number; dec: number } {
  const [x, y, z] = v;
  const r = Math.hypot(x, y, z);
  let ra = Math.atan2(y, x) / DEG;
  if (ra < 0) ra += 360;
  if (ra >= 360) ra -= 360;
  return { ra, dec: Math.asin(z / r) / DEG };
}

/**
 * The single helper mapping the world frame (Z-up) to Three.js axes (Y-up):
 * (x, y, z) → (x, z, −y). This is a rotation of −90° about X.
 */
export function worldToThree(v: Vec3): Vec3 {
  return [v[0], v[2], -v[1]];
}

/** Euler rotation (about X) that applies worldToThree to a Three.js group. */
export const WORLD_TO_THREE_ROTATION: [number, number, number] = [-Math.PI / 2, 0, 0];

/** Greenwich apparent sidereal time in hours [0, 24), from astronomy-engine. */
export function gastHours(date: Date): number {
  return SiderealTime(date);
}

/** Angle (radians) to rotate the Earth about +Z for the given time. */
export function earthRotationAngle(date: Date): number {
  return gastHours(date) * 15 * DEG;
}

/** Local apparent sidereal time in hours [0, 24) for an east-positive longitude in degrees. */
export function lstHours(date: Date, lonDeg: number): number {
  const h = gastHours(date) + lonDeg / 15;
  return ((h % 24) + 24) % 24;
}

/** Earth-fixed unit vector for geodetic-ish (spherical) lat/lon in degrees. */
export function latLonToVector(latDeg: number, lonDeg: number): Vec3 {
  return raDecToVector(lonDeg, latDeg);
}

/** Rotate a vector about +Z by angle (radians). */
export function rotateZ(v: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
}
