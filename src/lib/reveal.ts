import type { Observation, Site, SkyObject } from '../db/db';
import { formatSeparation, separation } from './angles';
import { weightedEstimate, type Estimate } from './estimate';
import { DEG } from './frames';
import { refPosition, type Catalogue, type RefEntry } from './reference';

/** Observed minus reference, all in degrees. */
export interface Comparison {
  sep: number;
  /** ΔRA·cos δ (observed − reference). */
  dRaCosDec: number;
  dDec: number;
  /** Separation within the stated (arcminute) uncertainty. */
  within: boolean;
}

export function compare(
  obs: { ra: number; dec: number; uncertainty: number },
  ref: { ra: number; dec: number },
): Comparison {
  const sep = separation(obs.ra, obs.dec, ref.ra, ref.dec);
  const dRa = ((obs.ra - ref.ra + 540) % 360) - 180;
  return {
    sep,
    dRaCosDec: dRa * Math.cos(ref.dec * DEG),
    dDec: obs.dec - ref.dec,
    within: sep * 60 <= obs.uncertainty,
  };
}

/** Signed offset display, same units as formatSeparation. */
export function formatOffset(deg: number): string {
  return `${deg < 0 ? '−' : '+'}${formatSeparation(Math.abs(deg))}`;
}

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Whether an observation counts toward skill stats (SPEC §7.3), given its object is linked. */
export function countsForSkill(o: Pick<Observation, 'loggedInPlanningMode' | 'editedAfterReveal'>): boolean {
  return !o.loggedInPlanningMode && !o.editedAfterReveal;
}

export type SiteMap = ReadonlyMap<string, Site>;

/** Reference position for an observation: at its time, from its site. */
export function refForObservation(ref: RefEntry, o: Observation, sites: SiteMap) {
  return refPosition(ref, new Date(o.time), sites.get(o.siteId));
}

/** Error of one observation against its object's reference, degrees. */
export function observationError(ref: RefEntry, o: Observation, sites: SiteMap): number {
  const p = refForObservation(ref, o, sites);
  return separation(o.ra, o.dec, p.ra, p.dec);
}

/**
 * Error of a Fixed estimate against the reference, taken at the time of the latest observation used.
 * Returns null without an estimate.
 */
export function estimateError(
  ref: RefEntry,
  est: Estimate | null,
  used: readonly Observation[],
  sites: SiteMap,
): number | null {
  if (!est || used.length === 0) return null;
  const latest = used.reduce((a, b) => (a.time > b.time ? a : b));
  const p = refForObservation(ref, latest, sites);
  return separation(est.ra, est.dec, p.ra, p.dec);
}

export interface ConvergencePoint {
  n: number;
  /** Arcminutes. */
  estimateError: number | null;
  observationError: number;
}

/**
 * Convergence (Fixed, linked): for each observation in time order, its own error and the error of
 * the running estimate from the included observations so far. Arcminutes.
 */
export function convergence(ref: RefEntry, obs: readonly Observation[], sites: SiteMap): ConvergencePoint[] {
  const sorted = [...obs].sort((a, b) => a.time.localeCompare(b.time));
  const used: Observation[] = [];
  return sorted.map((o, i) => {
    if (o.includeInEstimate) used.push(o);
    const est = weightedEstimate(used.map((u) => ({ ra: u.ra, dec: u.dec, sigma: u.uncertainty })));
    const e = estimateError(ref, est, used, sites);
    return {
      n: i + 1,
      estimateError: e === null ? null : e * 60,
      observationError: observationError(ref, o, sites) * 60,
    };
  });
}

export interface SkillPoint {
  id: string;
  objectId: string;
  time: string;
  method: Observation['method'];
  cls: SkyObject['cls'];
  /** Degrees. */
  error: number;
  /** Arcminutes. */
  uncertainty: number;
  within: boolean;
}

/** Observations that count toward skill stats, with their errors, oldest first. */
export function skillPoints(
  objects: readonly SkyObject[],
  observations: readonly Observation[],
  cat: Catalogue,
  sites: SiteMap,
): SkillPoint[] {
  const refs = new Map<string, { obj: SkyObject; ref: RefEntry }>();
  for (const obj of objects) {
    const ref = obj.refKey ? cat.byKey.get(obj.refKey) : undefined;
    if (ref) refs.set(obj.id, { obj, ref });
  }
  const out: SkillPoint[] = [];
  for (const o of observations) {
    const r = refs.get(o.objectId);
    if (!r || !countsForSkill(o)) continue;
    const c = compare(o, refForObservation(r.ref, o, sites));
    out.push({
      id: o.id,
      objectId: o.objectId,
      time: o.time,
      method: o.method,
      cls: r.obj.cls,
      error: c.sep,
      uncertainty: o.uncertainty,
      within: c.within,
    });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

/** Trailing rolling median over the last `window` values (fewer at the start). */
export function rollingMedian(values: readonly number[], window = 10): number[] {
  return values.map((_, i) => median(values.slice(Math.max(0, i - window + 1), i + 1))!);
}

/** Median error (degrees) this calendar month and last, in UTC. */
export function monthMedians(points: readonly SkillPoint[], now: Date) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const key = (yy: number, mm: number) => `${yy}-${String(mm + 1).padStart(2, '0')}`;
  const thisKey = key(y, m);
  const lastKey = m === 0 ? key(y - 1, 11) : key(y, m - 1);
  const of = (k: string) => median(points.filter((p) => p.time.startsWith(k)).map((p) => p.error));
  return { thisMonth: of(thisKey), lastMonth: of(lastKey) };
}

export type CalibrationLabel = 'too confident' | 'too cautious' | 'well calibrated';

/**
 * Share of observations within their stated uncertainty (target ≈ 68%).
 * Below 58% is "too confident", above 78% "too cautious".
 */
export function calibration(
  points: readonly SkillPoint[],
): { share: number; n: number; label: CalibrationLabel } | null {
  if (points.length === 0) return null;
  const share = points.filter((p) => p.within).length / points.length;
  const label: CalibrationLabel =
    share < 0.58 ? 'too confident' : share > 0.78 ? 'too cautious' : 'well calibrated';
  return { share, n: points.length, label };
}
