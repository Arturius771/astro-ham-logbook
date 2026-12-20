import { describe, expect, it } from 'vitest';
import { outlierFlags, weightedEstimate } from '../src/lib/estimate';
import { separation } from '../src/lib/angles';

describe('weighted vector mean', () => {
  it('averages across 0h/24h without wrapping to 12h', () => {
    const e = weightedEstimate([
      { ra: 359.5, dec: 10, sigma: 1 },
      { ra: 0.5, dec: 10, sigma: 1 },
    ])!;
    expect(Math.min(e.ra, 360 - e.ra)).toBeLessThan(1e-9);
    expect(e.dec).toBeGreaterThan(10);
    expect(e.dec).toBeLessThan(10.01);
  });

  it('averages near the pole where RA is meaningless', () => {
    const e = weightedEstimate([
      { ra: 0, dec: 89.9, sigma: 1 },
      { ra: 120, dec: 89.9, sigma: 1 },
      { ra: 240, dec: 89.9, sigma: 1 },
    ])!;
    expect(e.dec).toBeCloseTo(90, 6);
    const e2 = weightedEstimate([
      { ra: 0, dec: 89.5, sigma: 1 },
      { ra: 180, dec: 89.7, sigma: 1 },
    ])!;
    // Midpoint of two points 0.8° apart across the pole lies 0.4° from each, on the RA 0h side.
    expect(separation(e2.ra, e2.dec, 0, 89.5)).toBeCloseTo(0.4, 6);
    expect(e2.ra).toBeCloseTo(0, 6);
  });

  it('weights by 1/σ²', () => {
    const e = weightedEstimate([
      { ra: 100, dec: 0, sigma: 1 },
      { ra: 101, dec: 0, sigma: 2 },
    ])!;
    // weights 1 and 1/4 → 0.2 of the way
    expect(e.ra).toBeCloseTo(100.2, 4);
  });

  it('uncertainty is the larger of 1/√Σw and the weighted RMS distance', () => {
    const tight = weightedEstimate([
      { ra: 50, dec: 0, sigma: 2 },
      { ra: 50, dec: 0, sigma: 2 },
    ])!;
    expect(tight.uncertainty).toBeCloseTo(2 / Math.SQRT2, 9);
    const spread = weightedEstimate([
      { ra: 50, dec: 1, sigma: 1 },
      { ra: 50, dec: -1, sigma: 1 },
    ])!;
    expect(spread.uncertainty).toBeCloseTo(60, 3);
    expect(spread.count).toBe(2);
  });

  it('returns null for no measurements', () => {
    expect(weightedEstimate([])).toBeNull();
  });
});

describe('outlier flag', () => {
  it('flags an observation more than 3σ from the estimate made without it', () => {
    const good = [0, 0.01, 0.02, -0.01, -0.02, 0].map((d, i) => ({
      ra: 10 + d,
      dec: 20 + (i % 2) * 0.01,
      sigma: 5,
    }));
    const ms = [...good, { ra: 10, dec: 21, sigma: 5 }]; // 60′ away, 3σ = 15′
    expect(
      outlierFlags(
        ms,
        ms.map(() => true),
      ),
    ).toEqual([false, false, false, false, false, false, true]);
  });

  it('uses only included observations for the comparison estimate', () => {
    const ms = [
      { ra: 10, dec: 20, sigma: 5 },
      { ra: 10, dec: 21, sigma: 5 },
    ];
    // Excluding the first leaves nothing to compare the second with.
    expect(outlierFlags(ms, [false, true])).toEqual([true, false]);
    expect(outlierFlags([ms[0]], [true])).toEqual([false]);
  });
});
