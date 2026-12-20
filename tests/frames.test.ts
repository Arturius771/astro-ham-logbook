import { describe, expect, it } from 'vitest';
import {
  earthRotationAngle,
  gastHours,
  latLonToVector,
  lstHours,
  raDecToVector,
  rotateZ,
  vectorToRaDec,
  worldToThree,
} from '../src/lib/frames';

const SEC = 1 / 3600;

describe('direction vectors', () => {
  it('maps RA/Dec to (cos δ cos α, cos δ sin α, sin δ)', () => {
    const [x, y, z] = raDecToVector(90, 0);
    expect(x).toBeCloseTo(0, 12);
    expect(y).toBeCloseTo(1, 12);
    expect(z).toBeCloseTo(0, 12);
    expect(raDecToVector(123, 90)[2]).toBeCloseTo(1, 12);
  });

  it('round-trips RA/Dec', () => {
    for (const [ra, dec] of [
      [0, 0],
      [359.999, -45],
      [180, 89.9],
      [10.6847, 41.2692],
    ]) {
      const r = vectorToRaDec(raDecToVector(ra, dec));
      expect(r.ra).toBeCloseTo(ra, 9);
      expect(r.dec).toBeCloseTo(dec, 9);
    }
  });

  it('maps world Z-up to Three.js Y-up as a proper rotation', () => {
    expect(worldToThree([0, 0, 1])).toEqual([0, 1, -0]);
    expect(worldToThree([1, 0, 0])).toEqual([1, 0, -0]);
    expect(worldToThree([0, 1, 0])).toEqual([0, 0, -1]);
  });
});

describe('sidereal time', () => {
  // Meeus, Astronomical Algorithms, Example 12.a: 1987-04-10 0h UT.
  // Mean sidereal time 13h10m46.3668s; apparent 13h10m46.1351s.
  const date = new Date(Date.UTC(1987, 3, 10, 0, 0, 0));

  it('matches the published apparent sidereal time', () => {
    const expected = 13 + 10 / 60 + 46.1351 / 3600;
    expect(Math.abs(gastHours(date) - expected)).toBeLessThan(0.05 * SEC);
  });

  it('LST = GAST + east longitude', () => {
    const gast = gastHours(date);
    expect(lstHours(date, 0)).toBeCloseTo(gast, 12);
    expect(lstHours(date, 15)).toBeCloseTo(gast + 1, 12);
    // Dublin, 6.26°W
    expect(lstHours(date, -6.26)).toBeCloseTo(gast - 6.26 / 15, 12);
    // wraps into [0, 24)
    expect(lstHours(date, 180)).toBeCloseTo((gast + 12) % 24, 12);
  });

  it('GMST at J2000.0 is ~18h41m50.5s (GAST within the equation of the equinoxes)', () => {
    const gmst = 18.697374558;
    const gast = gastHours(new Date(Date.UTC(2000, 0, 1, 12)));
    expect(Math.abs(gast - gmst)).toBeLessThan(1.2 * SEC);
  });
});

describe('Earth orientation', () => {
  it('rotating by GAST makes the meridian at longitude λ face RA = GAST + λ', () => {
    const date = new Date(Date.UTC(2024, 2, 20, 3, 6, 0));
    const angle = earthRotationAngle(date);
    for (const lon of [0, 90, -6.26, 151.2, -122.4]) {
      const v = rotateZ(latLonToVector(0, lon), angle);
      const { ra } = vectorToRaDec(v);
      const expected = (((gastHours(date) * 15 + lon) % 360) + 360) % 360;
      const diff = Math.abs(((ra - expected + 540) % 360) - 180);
      expect(diff).toBeLessThan(1e-9);
      expect(ra / 15).toBeCloseTo(lstHours(date, lon), 9);
    }
  });

  it('keeps the pole fixed', () => {
    const v = rotateZ(latLonToVector(90, 0), 1.234);
    expect(v[2]).toBeCloseTo(1, 12);
  });
});
