import { describe, expect, it } from 'vitest';
import type { Observation, Site, SkyObject } from '../src/db/db';
import type { Catalogue, RefEntry } from '../src/lib/reference';
import {
  calibration,
  compare,
  convergence,
  median,
  monthMedians,
  rollingMedian,
  skillPoints,
  type SkillPoint,
} from '../src/lib/reveal';
import { planningOnLaunch } from '../src/state/ui';

const site: Site = {
  id: 's1',
  name: 'Home',
  lat: 53.35,
  lon: -6.29,
  elevation: 0,
  isDefault: true,
  createdAt: '',
  updatedAt: '',
};
const sites = new Map([[site.id, site]]);
const ref: RefEntry = {
  key: 'dso:TEST',
  kind: 'dso',
  name: 'Test',
  ids: [],
  mag: null,
  ra: 100,
  dec: 0,
  pmra: 0,
  pmdec: 0,
};
const cat: Catalogue = { entries: [ref], byKey: new Map([[ref.key, ref]]) };

function obs(id: string, p: Partial<Observation>): Observation {
  return {
    id,
    objectId: 'o1',
    time: '2026-01-10T00:00:00.000Z',
    siteId: 's1',
    raText: '',
    decText: '',
    equinox: 'J2000',
    ra: 100,
    dec: 0,
    uncertainty: 10,
    method: 'star-hop',
    methodOther: '',
    instrument: '',
    conditions: { seeing: null, transparency: null, bortle: null, notes: '' },
    notes: '',
    includeInEstimate: true,
    loggedInPlanningMode: false,
    revealedAt: null,
    editedAfterReveal: false,
    createdAt: '',
    updatedAt: '',
    ...p,
  };
}

describe('reveal comparison', () => {
  it('splits the error into ΔRA·cos δ and ΔDec, observed minus reference', () => {
    const c = compare({ ra: 100.2, dec: 60.1, uncertainty: 5 }, { ra: 100, dec: 60 });
    expect(c.dRaCosDec).toBeCloseTo(0.2 * Math.cos((60 * Math.PI) / 180), 9);
    expect(c.dDec).toBeCloseTo(0.1, 9);
    expect(c.sep * 60).toBeGreaterThan(5);
    expect(c.within).toBe(false);
  });

  it('wraps ΔRA across 0h', () => {
    const c = compare({ ra: 359.9, dec: 0, uncertainty: 10 }, { ra: 0.1, dec: 0 });
    expect(c.dRaCosDec).toBeCloseTo(-0.2, 9);
    expect(c.sep).toBeCloseTo(0.2, 9);
    expect(c.within).toBe(false);
    expect(compare({ ra: 0.05, dec: 0, uncertainty: 10 }, { ra: 359.95, dec: 0 }).within).toBe(true);
  });
});

describe('skill stats', () => {
  it('median and trailing rolling median', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(rollingMedian([5, 1, 3, 10], 3)).toEqual([5, 3, 3, 3]);
  });

  it('counts only linked, non-Planning, unedited observations', () => {
    const objects: SkyObject[] = [
      {
        id: 'o1',
        name: 'A',
        cls: 'fixed',
        refKey: ref.key,
        notes: '',
        status: { state: 'unknown', date: '', note: '' },
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'o2',
        name: 'B',
        cls: 'fixed',
        refKey: null,
        notes: '',
        status: { state: 'unknown', date: '', note: '' },
        createdAt: '',
        updatedAt: '',
      },
    ];
    const list = [
      obs('a', { ra: 100.1 }),
      obs('b', { loggedInPlanningMode: true }),
      obs('c', { editedAfterReveal: true }),
      obs('d', { objectId: 'o2' }),
    ];
    const pts = skillPoints(objects, list, cat, sites);
    expect(pts.map((p) => p.id)).toEqual(['a']);
    expect(pts[0].error).toBeCloseTo(0.1, 9);
    expect(pts[0].within).toBe(true);
  });

  it('compares this month with last month in UTC, across a year boundary', () => {
    const p = (time: string, error: number) => ({ time, error }) as SkillPoint;
    const pts = [p('2026-12-30T00:00:00Z', 4), p('2027-01-02T00:00:00Z', 1), p('2027-01-05T00:00:00Z', 3)];
    expect(monthMedians(pts, new Date('2027-01-20T00:00:00Z'))).toEqual({ thisMonth: 2, lastMonth: 4 });
  });

  it('labels calibration around the 68% target', () => {
    const p = (within: boolean) => ({ within }) as SkillPoint;
    expect(calibration([])).toBeNull();
    expect(calibration([p(true), p(false)])!.label).toBe('too confident');
    expect(calibration([p(true), p(true), p(false)])!.label).toBe('well calibrated');
    expect(calibration([p(true), p(true), p(true), p(true), p(false)])!.label).toBe('too cautious');
  });

  it('convergence: running estimate error shrinks as offsets cancel', () => {
    const list = [
      obs('a', { time: '2026-01-01T00:00:00Z', ra: 100.2 }),
      obs('b', { time: '2026-01-02T00:00:00Z', ra: 99.8 }),
    ];
    const c = convergence(ref, list, sites);
    expect(c[0].estimateError).toBeCloseTo(12, 6);
    expect(c[0].observationError).toBeCloseTo(12, 6);
    expect(c[1].estimateError).toBeCloseTo(0, 6);
    expect(c[1].observationError).toBeCloseTo(12, 6);
  });
});

describe('planning mode on launch', () => {
  it('opens in Logging mode on the first launch of a new local day', () => {
    expect(planningOnLaunch('2026-12-20', '2026-12-20')).toBe(true);
    expect(planningOnLaunch('2026-12-19', '2026-12-20')).toBe(false);
    expect(planningOnLaunch(null, '2026-12-20')).toBe(false);
    expect(planningOnLaunch('', '2026-12-20')).toBe(false);
  });
});
