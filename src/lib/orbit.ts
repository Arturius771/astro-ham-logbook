import { e_tilt, MakeTime, Rotation_EQD_EQJ } from 'astronomy-engine';
import { DEG, type Vec3 } from './frames';

/** Two-body orbit maths (SPEC §8). Positions in km, velocities in km/s, angles in degrees. */

/** Earth's gravitational parameter, km³/s² (EGM96/WGS 84). */
export const MU = 398600.4418;
/** Earth's equatorial radius, km (WGS 84). */
export const EARTH_RADIUS_KM = 6378.137;

export interface Elements {
  /** Semi-major axis, km (negative for hyperbolic orbits). */
  a: number;
  e: number;
  i: number;
  raan: number;
  /** Argument of periapsis. */
  argp: number;
  /** True anomaly. */
  nu: number;
  /** Seconds; NaN when e ≥ 1. */
  period: number;
  /** Altitudes above the equatorial radius, km. Apogee is NaN when e ≥ 1. */
  perigeeAlt: number;
  apogeeAlt: number;
}

const TINY = 1e-10;

export const norm = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: Vec3): Vec3 => scale(a, 1 / norm(a));

const wrap360 = (d: number) => ((d % 360) + 360) % 360;
/** Angle difference wrapped to (−180, 180]. */
export const wrap180 = (d: number) => {
  const w = wrap360(d + 180) - 180;
  return w === -180 ? 180 : w;
};
const clampAcos = (x: number) => Math.acos(Math.min(1, Math.max(-1, x)));

/**
 * Classical elements from a state vector. Conventions for the degenerate cases:
 * circular orbits use ω = 0 (ν is then the argument of latitude); equatorial orbits use Ω = 0
 * (ω is then the longitude of periapsis); circular equatorial orbits use Ω = ω = 0 (ν is the true longitude).
 */
export function stateToElements(r: Vec3, v: Vec3, mu = MU): Elements {
  const rn = norm(r);
  const vn = norm(v);
  const h = cross(r, v);
  const hn = norm(h);
  const n: Vec3 = [-h[1], h[0], 0];
  const nn = norm(n);
  const eVec = scale(sub(scale(r, vn * vn - mu / rn), scale(v, dot(r, v))), 1 / mu);
  const e = norm(eVec);
  const energy = (vn * vn) / 2 - mu / rn;
  const a = Math.abs(energy) < TINY ? Infinity : -mu / (2 * energy);
  const i = clampAcos(h[2] / hn) / DEG;
  const circular = e < 1e-9;
  const equatorial = nn / hn < 1e-11;

  let raan = 0;
  if (!equatorial) {
    raan = clampAcos(n[0] / nn) / DEG;
    if (n[1] < 0) raan = 360 - raan;
  }
  let argp = 0;
  let nu: number;
  if (!circular) {
    if (!equatorial) {
      argp = clampAcos(dot(n, eVec) / (nn * e)) / DEG;
      if (eVec[2] < 0) argp = 360 - argp;
    } else {
      argp = Math.atan2(eVec[1], eVec[0]) / DEG;
      if (h[2] < 0) argp = -argp;
      argp = wrap360(argp);
    }
    nu = clampAcos(dot(eVec, r) / (e * rn)) / DEG;
    if (dot(r, v) < 0) nu = 360 - nu;
  } else if (!equatorial) {
    nu = clampAcos(dot(n, r) / (nn * rn)) / DEG;
    if (r[2] < 0) nu = 360 - nu;
  } else {
    nu = Math.atan2(r[1], r[0]) / DEG;
    if (h[2] < 0) nu = -nu;
    nu = wrap360(nu);
  }
  const period = e < 1 ? 2 * Math.PI * Math.sqrt((a * a * a) / mu) : NaN;
  const p = (hn * hn) / mu;
  const rp = p / (1 + e);
  return {
    a,
    e,
    i,
    raan,
    argp,
    nu,
    period,
    perigeeAlt: rp - EARTH_RADIUS_KM,
    apogeeAlt: e < 1 ? a * (1 + e) - EARTH_RADIUS_KM : NaN,
  };
}

/** State vector from classical elements (the inverse of stateToElements, same conventions). */
export function elementsToState(
  el: Pick<Elements, 'a' | 'e' | 'i' | 'raan' | 'argp' | 'nu'>,
  mu = MU,
): { r: Vec3; v: Vec3 } {
  const p = el.a * (1 - el.e * el.e);
  const nu = el.nu * DEG;
  const rPf: Vec3 = [
    (p * Math.cos(nu)) / (1 + el.e * Math.cos(nu)),
    (p * Math.sin(nu)) / (1 + el.e * Math.cos(nu)),
    0,
  ];
  const k = Math.sqrt(mu / p);
  const vPf: Vec3 = [-k * Math.sin(nu), k * (el.e + Math.cos(nu)), 0];
  return { r: perifocalToEci(rPf, el), v: perifocalToEci(vPf, el) };
}

function perifocalToEci(x: Vec3, el: Pick<Elements, 'i' | 'raan' | 'argp'>): Vec3 {
  const O = el.raan * DEG;
  const w = el.argp * DEG;
  const i = el.i * DEG;
  const cO = Math.cos(O);
  const sO = Math.sin(O);
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const ci = Math.cos(i);
  const si = Math.sin(i);
  return [
    (cO * cw - sO * sw * ci) * x[0] + (-cO * sw - sO * cw * ci) * x[1],
    (sO * cw + cO * sw * ci) * x[0] + (-sO * sw + cO * cw * ci) * x[1],
    sw * si * x[0] + cw * si * x[1],
  ];
}

/** Solve Kepler's equation M = E − e sin E for E (radians). */
function eccentricAnomaly(M: number, e: number): number {
  let E = e < 0.8 ? M : Math.PI;
  for (let k = 0; k < 50; k++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-14) break;
  }
  return E;
}

/** Two-body (Kepler) propagation of an elliptical orbit by dt seconds. Returns null when e ≥ 1. */
export function propagateKepler(r: Vec3, v: Vec3, dt: number, mu = MU): { r: Vec3; v: Vec3 } | null {
  const el = stateToElements(r, v, mu);
  if (!(el.e < 1)) return null;
  const nu0 = el.nu * DEG;
  const E0 = 2 * Math.atan2(Math.sqrt(1 - el.e) * Math.sin(nu0 / 2), Math.sqrt(1 + el.e) * Math.cos(nu0 / 2));
  const M0 = E0 - el.e * Math.sin(E0);
  const n = Math.sqrt(mu / (el.a * el.a * el.a));
  const M = (((M0 + n * dt) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const E = eccentricAnomaly(M, el.e);
  const nu = 2 * Math.atan2(Math.sqrt(1 + el.e) * Math.sin(E / 2), Math.sqrt(1 - el.e) * Math.cos(E / 2));
  return elementsToState({ ...el, nu: nu / DEG }, mu);
}

/** Points around the osculating ellipse (one closed loop), or [] when e ≥ 1. */
export function ellipsePoints(r: Vec3, v: Vec3, steps = 256, mu = MU): Vec3[] {
  const el = stateToElements(r, v, mu);
  if (!(el.e < 1)) return [];
  const pts: Vec3[] = [];
  for (let k = 0; k <= steps; k++) {
    // Even steps in eccentric anomaly give a smooth curve for any eccentricity.
    const E = (k / steps) * 2 * Math.PI;
    const nu = 2 * Math.atan2(Math.sqrt(1 + el.e) * Math.sin(E / 2), Math.sqrt(1 - el.e) * Math.cos(E / 2));
    pts.push(elementsToState({ ...el, nu: nu / DEG }, mu).r);
  }
  return pts;
}

/** Position difference (solution − reference) in the reference's radial / in-track / cross-track frame. */
export function ric(
  rRef: Vec3,
  vRef: Vec3,
  r: Vec3,
): { radial: number; inTrack: number; crossTrack: number } {
  const R = unit(rRef);
  const C = unit(cross(rRef, vRef));
  const I = cross(C, R);
  const d = sub(r, rRef);
  return { radial: dot(d, R), inTrack: dot(d, I), crossTrack: dot(d, C) };
}

function applyRot(rot: number[][], v: Vec3): Vec3 {
  // astronomy-engine stores rotation matrices so that out[j] = Σ_i rot[i][j] · in[i].
  return [
    rot[0][0] * v[0] + rot[1][0] * v[1] + rot[2][0] * v[2],
    rot[0][1] * v[0] + rot[1][1] * v[1] + rot[2][1] * v[2],
    rot[0][2] * v[0] + rot[1][2] * v[1] + rot[2][2] * v[2],
  ];
}

/**
 * TEME (the SGP4 frame) → J2000 at a time: rotate by the equation of the equinoxes into the true
 * equator and equinox of date, then undo nutation and precession with astronomy-engine.
 */
export function temeToJ2000(x: Vec3, date: Date): Vec3 {
  const t = MakeTime(date);
  const eqeq = ((e_tilt(t).ee * 15) / 3600) * DEG; // seconds of time → radians
  const c = Math.cos(eqeq);
  const s = Math.sin(eqeq);
  const tod: Vec3 = [c * x[0] - s * x[1], s * x[0] + c * x[1], x[2]];
  return applyRot(Rotation_EQD_EQJ(t).rot, tod);
}

export interface Comparison {
  /** km */
  dr: number;
  /** m/s */
  dv: number;
  radial: number;
  inTrack: number;
  crossTrack: number;
  da: number;
  de: number;
  di: number;
  draan: number;
  dargp: number;
  /** seconds */
  dperiod: number;
}

/** Solution vs reference state at the same epoch (both J2000). Differences are solution − reference. */
export function compareStates(sol: { r: Vec3; v: Vec3 }, ref: { r: Vec3; v: Vec3 }): Comparison {
  const a = stateToElements(sol.r, sol.v);
  const b = stateToElements(ref.r, ref.v);
  return {
    dr: norm(sub(sol.r, ref.r)),
    dv: norm(sub(sol.v, ref.v)) * 1000,
    ...ric(ref.r, ref.v, sol.r),
    da: a.a - b.a,
    de: a.e - b.e,
    di: a.i - b.i,
    draan: wrap180(a.raan - b.raan),
    dargp: wrap180(a.argp - b.argp),
    dperiod: a.period - b.period,
  };
}

/** Marker opacity from |t − epoch|: full within one period, fading to faint by one day. */
export function fadeOpacity(dtSeconds: number, periodSeconds: number, faint = 0.15): number {
  const dt = Math.abs(dtSeconds);
  const P = Number.isFinite(periodSeconds) ? Math.min(periodSeconds, 86_400) : 0;
  if (dt <= P) return 1;
  if (dt >= 86_400) return faint;
  return 1 - ((dt - P) / (86_400 - P)) * (1 - faint);
}

/** "+1d 02h 03m 04s" style signed duration. */
export function formatDuration(seconds: number): string {
  const sign = seconds < 0 ? '−' : '+';
  let s = Math.round(Math.abs(seconds));
  const d = Math.floor(s / 86_400);
  s -= d * 86_400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${sign}${d ? `${d}d ` : ''}${p(h)}h ${p(m)}m ${p(s)}s`;
}

/** Parse a line of exactly six numbers (spaces, commas, tabs or semicolons between them). */
export function parseSixNumbers(text: string): number[] | null {
  const parts = text
    .trim()
    .split(/[\s,;]+/)
    .filter(Boolean);
  if (parts.length !== 6) return null;
  const nums = parts.map(Number);
  return nums.every(Number.isFinite) ? nums : null;
}
