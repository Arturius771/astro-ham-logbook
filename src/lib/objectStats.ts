import type { Observation, SkyObject } from '../db/db';
import { separation } from './angles';
import { outlierFlags, weightedEstimate, type Estimate } from './estimate';

export interface ObjectStats {
  /** Fixed objects only: estimate from included observations. */
  estimate: Estimate | null;
  /** Observation id → outlier flag (Fixed objects only). */
  outliers: Map<string, boolean>;
  /** Observation id → offset from the estimate, degrees. */
  offsets: Map<string, number>;
}

export function objectStats(obj: SkyObject, observations: readonly Observation[]): ObjectStats {
  const outliers = new Map<string, boolean>();
  const offsets = new Map<string, number>();
  if (obj.cls !== 'fixed') return { estimate: null, outliers, offsets };
  const ms = observations.map((o) => ({ ra: o.ra, dec: o.dec, sigma: o.uncertainty }));
  const included = observations.map((o) => o.includeInEstimate);
  const estimate = weightedEstimate(ms.filter((_, i) => included[i]));
  const flags = outlierFlags(ms, included);
  observations.forEach((o, i) => {
    outliers.set(o.id, flags[i]);
    if (estimate) offsets.set(o.id, separation(estimate.ra, estimate.dec, o.ra, o.dec));
  });
  return { estimate, outliers, offsets };
}
