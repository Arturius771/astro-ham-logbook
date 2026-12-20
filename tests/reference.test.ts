import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Body, Equator, Observer } from 'astronomy-engine';
import { separation } from '../src/lib/angles';
import {
  bodyAt,
  buildCatalogue,
  kindsForClass,
  nearbyEntries,
  normaliseId,
  refPosition,
  searchCatalogue,
  starAt,
  type DsoJson,
  type StarsJson,
} from '../src/lib/reference';

const read = <T>(name: string) =>
  JSON.parse(readFileSync(new URL(`../public/data/${name}`, import.meta.url), 'utf8')) as T;
const cat = buildCatalogue(read<StarsJson>('stars.json'), read<DsoJson>('dso.json'));

describe('reference catalogue', () => {
  it('ships under 5 MB with stars to V 6.5, NGC/IC and Messier objects', () => {
    const size =
      readFileSync(new URL('../public/data/stars.json', import.meta.url)).length +
      readFileSync(new URL('../public/data/dso.json', import.meta.url)).length;
    expect(size).toBeLessThan(5 * 1024 * 1024);
    const stars = cat.entries.filter((e) => e.kind === 'star');
    expect(stars.length).toBeGreaterThan(8000);
    expect(stars.every((s) => (s.mag ?? 99) <= 6.5)).toBe(true);
    const messier = cat.entries.filter((e) => e.kind === 'dso' && /^M\d+$/.test(e.name));
    expect(messier.length).toBe(109); // M102 is a duplicate of M101 in OpenNGC
  });

  it('normalises IDs', () => {
    expect(normaliseId('NGC 0224')).toBe('ngc224');
    expect(normaliseId('m 31')).toBe('m31');
    expect(normaliseId('HIP 91262')).toBe('hip91262');
  });

  it('finds entries by name and ID', () => {
    expect(searchCatalogue(cat, 'Vega')[0].key).toBe('star:HIP 91262');
    expect(searchCatalogue(cat, 'HIP 91262')[0].name).toBe('Vega');
    expect(searchCatalogue(cat, 'alp lyr')[0].name).toBe('Vega');
    const m31 = searchCatalogue(cat, 'M31')[0];
    expect(m31.name).toBe('M31');
    expect(m31.ids).toContain('NGC 224');
    expect(m31.ids).toContain('Andromeda Galaxy');
    expect(searchCatalogue(cat, 'ngc224')[0].key).toBe(m31.key);
    expect(searchCatalogue(cat, 'Jupiter')[0].key).toBe('body:Jupiter');
    const fixedHits = searchCatalogue(cat, 'Jupiter', { kinds: kindsForClass('fixed') });
    expect(fixedHits.every((e) => e.kind !== 'body')).toBe(true);
    expect(fixedHits.length).toBeGreaterThan(0); // e.g. "Jupiter's Ghost Nebula"
    expect(searchCatalogue(cat, '')).toEqual([]);
  });

  it('applies proper motion from epoch 2000 (Barnard’s star ≈ 10.4″/yr)', () => {
    const barnard = cat.byKey.get('star:HIP 87937');
    // Barnard's star is V 9.5, so it is not in the bundled subset; use its catalogue values directly.
    expect(barnard).toBeUndefined();
    const e = { ra: 269.4520769, dec: 4.6933649, pmra: -798.58, pmdec: 10328.12 };
    const p = starAt(e, new Date(Date.UTC(2025, 0, 1, 12)));
    const moved = separation(e.ra, e.dec, p.ra, p.dec) * 3600;
    expect(moved).toBeGreaterThan(25 * 10.3);
    expect(moved).toBeLessThan(25 * 10.5);
    expect(p.dec).toBeGreaterThan(e.dec);
  });

  it('Mizar–Alcor separation from the bundled data ≈ 11.8′', () => {
    const mizar = searchCatalogue(cat, 'Mizar')[0];
    const alcor = searchCatalogue(cat, 'Alcor')[0];
    const t = new Date(Date.UTC(2026, 0, 1));
    const a = refPosition(mizar, t);
    const b = refPosition(alcor, t);
    expect(separation(a.ra, a.dec, b.ra, b.dec) * 60).toBeCloseTo(11.8, 1);
  });

  it('computes bodies with astronomy-engine, topocentric when a site is given', () => {
    const t = new Date(Date.UTC(2026, 2, 1, 22));
    const site = { lat: 53.35, lon: -6.29, elevation: 50 };
    const eq = Equator(Body.Jupiter, t, new Observer(53.35, -6.29, 50), false, true);
    const j = bodyAt('Jupiter', t, site);
    expect(j.ra).toBeCloseTo(eq.ra * 15, 9);
    expect(j.dec).toBeCloseTo(eq.dec, 9);
    // Jupiter's parallax is a few arcseconds; the Moon's is up to about a degree.
    const jg = bodyAt('Jupiter', t, null);
    expect(separation(j.ra, j.dec, jg.ra, jg.dec) * 3600).toBeLessThan(3);
    const m = bodyAt('Moon', t, site);
    const mg = bodyAt('Moon', t, null);
    expect(separation(m.ra, m.dec, mg.ra, mg.dec)).toBeGreaterThan(0.2);
  });

  it('suggests up to three entries within 2°, nearest first', () => {
    const t = new Date(Date.UTC(2026, 0, 1));
    const near = nearbyEntries(cat, 279.25, 38.8, t);
    expect(near[0].name).toBe('Vega');
    expect(near.length).toBeLessThanOrEqual(3);
    expect(nearbyEntries(cat, 279.25, 38.8, t, 0.01)).toEqual([]);
  });
});
