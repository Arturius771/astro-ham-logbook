import type { OrbitSolution, Tle } from '../db/db';
import type { Vec3 } from './frames';
import { compareStates, stateToElements, wrap180, type Comparison, type Elements } from './orbit';
import { nearestTle, tleStateJ2000, TLE_GAP_WARN_DAYS } from './tle';

/** Solution vs reference orbit at the solution epoch (SPEC §8.3–8.4). */
export type SolutionCheck =
  | { kind: 'none' }
  | { kind: 'failed'; tle: Tle; gapDays: number }
  | { kind: 'ok'; tle: Tle; gapDays: number; warn: boolean; ref: { r: Vec3; v: Vec3 }; cmp: Comparison };

export function checkSolution(
  sol: Pick<OrbitSolution, 'epoch' | 'r' | 'v'>,
  tles: readonly Tle[],
): SolutionCheck {
  const near = nearestTle(tles, sol.epoch);
  if (!near) return { kind: 'none' };
  const ref = tleStateJ2000(near.tle.line1, near.tle.line2, new Date(sol.epoch));
  if (!ref) return { kind: 'failed', tle: near.tle, gapDays: near.gapDays };
  return {
    kind: 'ok',
    tle: near.tle,
    gapDays: near.gapDays,
    warn: near.gapDays > TLE_GAP_WARN_DAYS,
    ref,
    cmp: compareStates({ r: sol.r, v: sol.v }, ref),
  };
}

/** |Δr| in km, or null without a usable reference. */
export function deltaR(sol: Pick<OrbitSolution, 'epoch' | 'r' | 'v'>, tles: readonly Tle[]): number | null {
  const c = checkSolution(sol, tles);
  return c.kind === 'ok' ? c.cmp.dr : null;
}

/** Osculating elements of a TLE at its own epoch (J2000), or null if SGP4 fails. */
export function tleElements(tle: Pick<Tle, 'line1' | 'line2' | 'epoch'>): Elements | null {
  const s = tleStateJ2000(tle.line1, tle.line2, new Date(tle.epoch));
  return s ? stateToElements(s.r, s.v) : null;
}

export interface EvolutionPoint {
  t: number;
  perigeeAlt: number;
  apogeeAlt: number;
  i: number;
  raan: number;
}

const point = (t: number, el: Elements): EvolutionPoint => ({
  t,
  perigeeAlt: el.perigeeAlt,
  apogeeAlt: el.apogeeAlt,
  i: el.i,
  raan: el.raan,
});

/** One point per solution, in epoch order. */
export function solutionSeries(sols: readonly OrbitSolution[]): EvolutionPoint[] {
  return [...sols]
    .sort((a, b) => a.epoch.localeCompare(b.epoch))
    .map((s) => point(Date.parse(s.epoch), stateToElements(s.r, s.v)));
}

/** The same elements from each stored TLE at its epoch, in epoch order. */
export function tleSeries(tles: readonly Tle[]): EvolutionPoint[] {
  return [...tles]
    .sort((a, b) => a.epoch.localeCompare(b.epoch))
    .flatMap((t) => {
      const el = tleElements(t);
      return el ? [point(Date.parse(t.epoch), el)] : [];
    });
}

export interface EvolutionSummary {
  first: OrbitSolution;
  latest: OrbitSolution;
  dPerigeeAlt: number;
  dApogeeAlt: number;
  di: number;
  draan: number;
  /** Mean altitude (a − Earth radius) change per day, km/day. */
  meanAltPerDay: number;
  elapsedSeconds: number;
}

/** First vs latest solution (SPEC §8.7). Null with fewer than two solutions. */
export function evolutionSummary(sols: readonly OrbitSolution[]): EvolutionSummary | null {
  if (sols.length < 2) return null;
  const sorted = [...sols].sort((a, b) => a.epoch.localeCompare(b.epoch));
  const first = sorted[0];
  const latest = sorted[sorted.length - 1];
  const a = stateToElements(first.r, first.v);
  const b = stateToElements(latest.r, latest.v);
  const elapsedSeconds = (Date.parse(latest.epoch) - Date.parse(first.epoch)) / 1000;
  const days = elapsedSeconds / 86_400;
  return {
    first,
    latest,
    dPerigeeAlt: b.perigeeAlt - a.perigeeAlt,
    dApogeeAlt: b.apogeeAlt - a.apogeeAlt,
    di: b.i - a.i,
    draan: wrap180(b.raan - a.raan),
    meanAltPerDay: days > 0 ? (b.a - a.a) / days : NaN,
    elapsedSeconds,
  };
}

export interface SatSkillPoint {
  id: string;
  epoch: string;
  objectId: string;
  /** km */
  dr: number;
}

/** Satellite skill points: |Δr| at epoch for solutions with a reference, not logged in Planning mode. */
export function satelliteSkillPoints(sols: readonly OrbitSolution[], tles: readonly Tle[]): SatSkillPoint[] {
  const byObject = new Map<string, Tle[]>();
  for (const t of tles) byObject.set(t.objectId, [...(byObject.get(t.objectId) ?? []), t]);
  return sols
    .filter((s) => !s.loggedInPlanningMode)
    .flatMap((s) => {
      const dr = deltaR(s, byObject.get(s.objectId) ?? []);
      return dr === null ? [] : [{ id: s.id, epoch: s.epoch, objectId: s.objectId, dr }];
    })
    .sort((a, b) => a.epoch.localeCompare(b.epoch));
}
