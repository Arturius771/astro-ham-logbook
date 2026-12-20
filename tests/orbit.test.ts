import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../src/lib/frames';
import {
  compareStates,
  cross,
  elementsToState,
  ellipsePoints,
  fadeOpacity,
  norm,
  parseSixNumbers,
  propagateKepler,
  ric,
  scale,
  stateToElements,
  sub,
  temeToJ2000,
  wrap180,
} from '../src/lib/orbit';
import { nearestTle, parseTle, tleEpoch, tleStateJ2000 } from '../src/lib/tle';
import { checkSolution, evolutionSummary, satelliteSkillPoints } from '../src/lib/satellite';
import type { OrbitSolution, Tle } from '../src/db/db';
import { ISS_OEM_STATE, ISS_TLE } from './fixtures/iss';

const close = (a: Vec3, b: Vec3, tol: number) => expect(norm(sub(a, b))).toBeLessThan(tol);
const angleClose = (a: number, b: number, tol = 1e-8) => expect(Math.abs(wrap180(a - b))).toBeLessThan(tol);

describe('state vector ↔ elements', () => {
  const cases = {
    circular: { a: 7000, e: 0, i: 51.6, raan: 30, argp: 0, nu: 123 },
    elliptical: { a: 26_600, e: 0.74, i: 63.4, raan: 250, argp: 270, nu: 40 },
    inclined: { a: 12_000, e: 0.2, i: 98.7, raan: 10, argp: 45, nu: 300 },
    nearEquatorial: { a: 42_164, e: 0.0003, i: 0.05, raan: 80, argp: 120, nu: 10 },
  };
  for (const [name, el] of Object.entries(cases)) {
    it(`round-trips a ${name} orbit`, () => {
      const s = elementsToState(el);
      const back = stateToElements(s.r, s.v);
      expect(back.a).toBeCloseTo(el.a, 6);
      expect(back.e).toBeCloseTo(el.e, 10);
      angleClose(back.i, el.i);
      const s2 = elementsToState(back);
      close(s2.r, s.r, 1e-6);
      close(s2.v, s.v, 1e-9);
      if (el.e > 0) {
        angleClose(back.raan, el.raan, 1e-6);
        angleClose(back.argp, el.argp, 1e-6);
        angleClose(back.nu, el.nu, 1e-6);
      }
    });
  }

  it('gives period and perigee/apogee altitudes', () => {
    const el = stateToElements(
      ...(Object.values(elementsToState({ a: 7000, e: 0.01, i: 10, raan: 0, argp: 0, nu: 0 })) as [
        Vec3,
        Vec3,
      ]),
    );
    expect(el.period).toBeCloseTo(2 * Math.PI * Math.sqrt(7000 ** 3 / 398600.4418), 6);
    expect(el.perigeeAlt).toBeCloseTo(7000 * 0.99 - 6378.137, 6);
    expect(el.apogeeAlt).toBeCloseTo(7000 * 1.01 - 6378.137, 6);
  });

  it('flags hyperbolic orbits with e ≥ 1', () => {
    const el = stateToElements([7000, 0, 0], [0, 12, 0]);
    expect(el.e).toBeGreaterThan(1);
    expect(el.period).toBeNaN();
  });
});

describe('two-body propagation', () => {
  it('returns to the start after one period (< 1 m)', () => {
    for (const el of [
      { a: 6800, e: 0.001, i: 51.6, raan: 20, argp: 30, nu: 40 },
      { a: 26_600, e: 0.74, i: 63.4, raan: 250, argp: 270, nu: 200 },
    ]) {
      const s = elementsToState(el);
      const P = stateToElements(s.r, s.v).period;
      const after = propagateKepler(s.r, s.v, P)!;
      expect(norm(sub(after.r, s.r))).toBeLessThan(0.001);
    }
  });

  it('moves half way round in half a period', () => {
    const s = elementsToState({ a: 7000, e: 0, i: 0, raan: 0, argp: 0, nu: 0 });
    const P = stateToElements(s.r, s.v).period;
    close(propagateKepler(s.r, s.v, P / 2)!.r, [-7000, 0, 0], 1e-6);
  });

  it('draws a closed ellipse through the state', () => {
    const s = elementsToState({ a: 9000, e: 0.2, i: 30, raan: 0, argp: 0, nu: 0 });
    const pts = ellipsePoints(s.r, s.v, 64);
    close(pts[0], s.r, 1e-6);
    close(pts[64], pts[0], 1e-6);
    expect(ellipsePoints([7000, 0, 0], [0, 12, 0])).toEqual([]);
  });
});

describe('TEME → J2000', () => {
  it('matches Vallado example 3-15 (2004-04-06 07:51:28.386 UTC) within 5 m', () => {
    const j2000 = temeToJ2000(
      [5094.1801621, 6127.6446595, 6380.3445327],
      new Date('2004-04-06T07:51:28.386Z'),
    );
    close(j2000, [5102.508958, 6123.011401, 6378.136928], 0.005);
  });
});

describe('RIC decomposition', () => {
  const ref = elementsToState({ a: 6790, e: 0.0007, i: 51.64, raan: 282.66, argp: 90.7, nu: 6 });
  const R = scale(ref.r, 1 / norm(ref.r));
  const C = scale(cross(ref.r, ref.v), 1 / norm(cross(ref.r, ref.v)));
  const I = cross(C, R);

  it('splits a perturbed position into radial, in-track and cross-track', () => {
    const d: Vec3 = [R, I, C].reduce<Vec3>(
      (acc, axis, k) => [
        acc[0] + axis[0] * [2, -3, 0.5][k],
        acc[1] + axis[1] * [2, -3, 0.5][k],
        acc[2] + axis[2] * [2, -3, 0.5][k],
      ],
      [0, 0, 0],
    );
    const out = ric(ref.r, ref.v, [ref.r[0] + d[0], ref.r[1] + d[1], ref.r[2] + d[2]]);
    expect(out.radial).toBeCloseTo(2, 9);
    expect(out.inTrack).toBeCloseTo(-3, 9);
    expect(out.crossTrack).toBeCloseTo(0.5, 9);
  });

  it('reports |Δr|, |Δv| and element differences', () => {
    const sol = {
      r: [ref.r[0] + R[0], ref.r[1] + R[1], ref.r[2] + R[2]] as Vec3,
      v: [ref.v[0], ref.v[1], ref.v[2] + 0.001] as Vec3,
    };
    const c = compareStates(sol, ref);
    expect(c.dr).toBeCloseTo(1, 9);
    expect(c.dv).toBeCloseTo(1, 6);
    expect(c.radial).toBeCloseTo(1, 9);
    expect(Math.abs(c.inTrack)).toBeLessThan(1e-9);
    expect(c.da).toBeGreaterThan(0);
  });
});

describe('TLEs', () => {
  it('parses a TLE with a name line', () => {
    const t = parseTle(ISS_TLE);
    expect(t.name).toBe('ISS (ZARYA)');
    expect(t.norad).toBe(25544);
    expect(t.epoch).toBe('2022-02-02T16:32:10.521Z');
  });

  it('rejects bad input', () => {
    const lines = ISS_TLE.split('\n');
    expect(() => parseTle(lines[1])).toThrow();
    expect(() => parseTle(`${lines[1]}\n${lines[2].replace('51.6448', '51.6449')}`)).toThrow(/Checksum/);
  });

  it('reads epochs in both centuries', () => {
    expect(tleEpoch('99001.50000000').toISOString()).toBe('1999-01-01T12:00:00.000Z');
    expect(tleEpoch('26100.00000000').toISOString()).toBe('2026-04-10T00:00:00.000Z');
  });

  it('picks the TLE nearest an epoch', () => {
    const tles = [{ epoch: '2026-01-01T00:00:00Z' }, { epoch: '2026-01-05T00:00:00Z' }];
    expect(nearestTle(tles, '2026-01-04T00:00:00Z')!.tle).toBe(tles[1]);
    expect(nearestTle(tles, '2026-01-04T00:00:00Z')!.gapDays).toBeCloseTo(1, 9);
    expect(nearestTle([], '2026-01-04T00:00:00Z')).toBeNull();
  });

  it('an ISS vector from the NASA ephemeris is within 5 km of a contemporaneous TLE', () => {
    const t = parseTle(ISS_TLE);
    const ref = tleStateJ2000(t.line1, t.line2, new Date(ISS_OEM_STATE.epoch))!;
    const c = compareStates({ r: ISS_OEM_STATE.r, v: ISS_OEM_STATE.v }, ref);
    expect(c.dr).toBeLessThan(5);
    expect(c.dv).toBeLessThan(10);
  });
});

const tle = (over: Partial<Tle> = {}): Tle => {
  const t = parseTle(ISS_TLE);
  return { id: 't1', objectId: 'iss', createdAt: '', updatedAt: '', ...t, ...over };
};
const sol = (over: Partial<OrbitSolution> = {}): OrbitSolution => ({
  id: 's1',
  objectId: 'iss',
  epoch: ISS_OEM_STATE.epoch,
  frame: 'J2000',
  input: [...ISS_OEM_STATE.r, ...ISS_OEM_STATE.v],
  r: ISS_OEM_STATE.r,
  v: ISS_OEM_STATE.v,
  method: 'gauss',
  methodOther: '',
  observationIds: [],
  notes: '',
  loggedInPlanningMode: false,
  createdAt: '',
  updatedAt: '',
  ...over,
});

describe('solution checks', () => {
  it('says when there is no reference orbit', () => {
    expect(checkSolution(sol(), []).kind).toBe('none');
  });

  it('warns when the nearest TLE is more than 3 days away', () => {
    const c = checkSolution(sol({ epoch: '2022-02-06T16:32:00.000Z' }), [tle()]);
    expect(c.kind).toBe('ok');
    if (c.kind === 'ok') expect(c.warn).toBe(true);
    const near = checkSolution(sol(), [tle()]);
    if (near.kind === 'ok') expect(near.warn).toBe(false);
  });

  it('skill points skip Planning mode and solutions without a reference', () => {
    const pts = satelliteSkillPoints(
      [sol(), sol({ id: 's2', loggedInPlanningMode: true }), sol({ id: 's3', objectId: 'other' })],
      [tle()],
    );
    expect(pts.map((p) => p.id)).toEqual(['s1']);
    expect(pts[0].dr).toBeLessThan(5);
  });

  it('summarises first vs latest solution', () => {
    const a = elementsToState({ a: 6800, e: 0.001, i: 51.6, raan: 20, argp: 30, nu: 40 });
    const b = elementsToState({ a: 6798, e: 0.001, i: 51.7, raan: 10, argp: 30, nu: 40 });
    const s = evolutionSummary([
      sol({ id: 'b', epoch: '2026-01-03T00:00:00.000Z', ...b }),
      sol({ id: 'a', epoch: '2026-01-01T00:00:00.000Z', ...a }),
    ])!;
    expect(s.first.id).toBe('a');
    expect(s.elapsedSeconds).toBe(2 * 86_400);
    expect(s.meanAltPerDay).toBeCloseTo(-1, 6);
    expect(s.di).toBeCloseTo(0.1, 6);
    expect(s.draan).toBeCloseTo(-10, 6);
    expect(evolutionSummary([sol()])).toBeNull();
  });
});

describe('helpers', () => {
  it('fades the marker from full within one period to faint by one day', () => {
    expect(fadeOpacity(3000, 5560)).toBe(1);
    expect(fadeOpacity(-86_400, 5560)).toBeCloseTo(0.15, 9);
    const mid = fadeOpacity(40_000, 5560);
    expect(mid).toBeGreaterThan(0.15);
    expect(mid).toBeLessThan(1);
  });

  it('parses a pasted line of six numbers', () => {
    expect(parseSixNumbers('1 2 3, 4.5\t-5e-1 6')).toEqual([1, 2, 3, 4.5, -0.5, 6]);
    expect(parseSixNumbers('1 2 3')).toBeNull();
    expect(parseSixNumbers('1 2 3 4 5 x')).toBeNull();
  });
});
