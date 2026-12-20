import { describe, expect, it } from 'vitest';
import { greatCircle, parseLatLon } from '../src/lib/geo';
import { bandFor } from '../src/lib/ham';

describe('great-circle distance and bearing', () => {
  it('matches a quarter of the equator', () => {
    const r = greatCircle(0, 0, 0, 90);
    expect(r.distanceKm).toBeCloseTo((Math.PI / 2) * 6371.0088, 6);
    expect(r.bearingDeg).toBeCloseTo(90, 9);
  });
  it('points north and south along a meridian', () => {
    expect(greatCircle(10, 20, 30, 20).bearingDeg).toBeCloseTo(0, 9);
    expect(greatCircle(30, 20, 10, 20).bearingDeg).toBeCloseTo(180, 9);
    expect(greatCircle(10, 20, 30, 20).distanceKm).toBeCloseTo((20 * Math.PI * 6371.0088) / 180, 6);
  });
  it('agrees with the haversine formula (Dublin → New York)', () => {
    const [φ1, λ1, φ2, λ2] = [53.3498, -6.2603, 40.7128, -74.006].map((d) => (d * Math.PI) / 180);
    const h = Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2;
    const hav = 2 * 6371.0088 * Math.asin(Math.sqrt(h));
    const r = greatCircle(53.3498, -6.2603, 40.7128, -74.006);
    expect(r.distanceKm).toBeCloseTo(hav, 6);
    expect(r.bearingDeg).toBeGreaterThan(270);
    expect(r.bearingDeg).toBeLessThan(300);
  });
  it('is stable for antipodes and identical points', () => {
    expect(greatCircle(0, 0, 0, 180).distanceKm).toBeCloseTo(Math.PI * 6371.0088, 6);
    expect(greatCircle(12, 34, 12, 34).distanceKm).toBe(0);
  });
});

describe('lat/lon text', () => {
  it('parses signed and lettered pairs', () => {
    expect(parseLatLon('53.35, -6.29')).toEqual({ lat: 53.35, lon: -6.29 });
    expect(parseLatLon('53.35N 6.29W')).toEqual({ lat: 53.35, lon: -6.29 });
    expect(parseLatLon('91, 0')).toBeNull();
    expect(parseLatLon('IO63ui')).toBeNull();
  });
});

describe('band from frequency', () => {
  it('uses the ADIF band limits', () => {
    expect(bandFor(14.074)).toBe('20m');
    expect(bandFor(145.825)).toBe('2m');
    expect(bandFor(7.3)).toBe('40m');
    expect(bandFor(436.795)).toBe('70cm');
    expect(bandFor(15)).toBe('');
  });
});
