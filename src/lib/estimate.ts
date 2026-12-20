import { raDecToVector, vectorToRaDec, type Vec3 } from './frames';
import { separation } from './angles';

export interface Measurement {
  /** J2000 degrees. */
  ra: number;
  dec: number;
  /** Stated 1σ uncertainty, arcminutes. */
  sigma: number;
}

export interface Estimate {
  ra: number;
  dec: number;
  /** Arcminutes: the larger of 1/√Σw and the weighted RMS distance to the mean. */
  uncertainty: number;
  count: number;
}

/**
 * Weighted vector mean: wᵢ = 1/σᵢ², m = normalise(Σ wᵢ vᵢ). RA is never averaged directly.
 * Returns null for no measurements or a degenerate (zero-length) sum.
 */
export function weightedEstimate(ms: readonly Measurement[]): Estimate | null {
  if (ms.length === 0) return null;
  const sum: Vec3 = [0, 0, 0];
  let wSum = 0;
  const ws = ms.map((m) => 1 / (m.sigma * m.sigma));
  ms.forEach((m, i) => {
    const v = raDecToVector(m.ra, m.dec);
    sum[0] += ws[i] * v[0];
    sum[1] += ws[i] * v[1];
    sum[2] += ws[i] * v[2];
    wSum += ws[i];
  });
  if (Math.hypot(...sum) < 1e-12 * wSum) return null;
  const { ra, dec } = vectorToRaDec(sum);
  let sq = 0;
  ms.forEach((m, i) => {
    const d = separation(ra, dec, m.ra, m.dec) * 60;
    sq += ws[i] * d * d;
  });
  const rms = Math.sqrt(sq / wSum);
  return { ra, dec, uncertainty: Math.max(1 / Math.sqrt(wSum), rms), count: ms.length };
}

/**
 * Outlier flags: an observation is flagged when it lies more than 3σᵢ from the estimate made
 * from the other included observations. Observations are never excluded automatically.
 * `included[i]` says whether observation i takes part in the estimate.
 */
export function outlierFlags(ms: readonly Measurement[], included: readonly boolean[]): boolean[] {
  return ms.map((m, i) => {
    const others = ms.filter((_, j) => j !== i && included[j]);
    const est = weightedEstimate(others);
    if (!est) return false;
    return separation(est.ra, est.dec, m.ra, m.dec) * 60 > 3 * m.sigma;
  });
}
