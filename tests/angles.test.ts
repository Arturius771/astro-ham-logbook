import { describe, expect, it } from 'vitest';
import { Body, Equator, Observer } from 'astronomy-engine';
import { formatSeparation, ofDateToJ2000, parseDec, parseRa, separation, toJ2000 } from '../src/lib/angles';

function ra(text: string): number {
  const r = parseRa(text);
  if (!r.ok) throw new Error(r.error);
  return r.deg;
}
function dec(text: string): number {
  const r = parseDec(text);
  if (!r.ok) throw new Error(r.error);
  return r.deg;
}

describe('RA parsing', () => {
  it('accepts hh:mm:ss.s, hh mm ss, decimal hours and degrees', () => {
    expect(ra('12:30:00.0')).toBeCloseTo(187.5, 12);
    expect(ra('00:42:44.3')).toBeCloseTo((42 / 60 + 44.3 / 3600) * 15, 12);
    expect(ra('12 30 00')).toBeCloseTo(187.5, 12);
    expect(ra('12h')).toBeCloseTo(180, 12);
    expect(ra('12.5h')).toBeCloseTo(187.5, 12);
    expect(ra('187.5°')).toBeCloseTo(187.5, 12);
    expect(ra('  5:35  ')).toBeCloseTo(5 * 15 + 35 / 4, 12);
  });

  it('rejects out-of-range, malformed and unit-less values', () => {
    for (const bad of [
      '24:00:00',
      '25h',
      '360°',
      '12:60:00',
      '12:30:60',
      '-1h',
      'abc',
      '12.5',
      '',
      '12.5:30',
    ]) {
      expect(parseRa(bad).ok, bad).toBe(false);
    }
    expect(ra('23:59:59.9')).toBeLessThan(360);
  });
});

describe('Dec parsing', () => {
  it('accepts ±dd:mm:ss, ±dd mm ss and decimal degrees', () => {
    expect(dec('+41:16:09')).toBeCloseTo(41 + 16 / 60 + 9 / 3600, 12);
    expect(dec('-05 23 28')).toBeCloseTo(-(5 + 23 / 60 + 28 / 3600), 12);
    expect(dec('38.7837')).toBeCloseTo(38.7837, 12);
    expect(dec('-12.5°')).toBeCloseTo(-12.5, 12);
    expect(dec('−8:12:05')).toBeCloseTo(-(8 + 12 / 60 + 5 / 3600), 12);
    expect(dec('90')).toBe(90);
  });

  it('keeps -00:30:00 negative', () => {
    expect(dec('-00:30:00')).toBeCloseTo(-0.5, 12);
    expect(dec('-0 30 0')).toBeCloseTo(-0.5, 12);
    expect(dec('+00:30:00')).toBeCloseTo(0.5, 12);
  });

  it('rejects out-of-range and malformed values', () => {
    for (const bad of ['91', '-90:00:01', '45:60:00', 'x', '', '+-10']) {
      expect(parseDec(bad).ok, bad).toBe(false);
    }
  });
});

describe('equinox of date → J2000', () => {
  it('matches astronomy-engine for a planet seen in both frames', () => {
    const observer = new Observer(53.35, -6.29, 50);
    for (const iso of ['2025-06-01T22:00:00Z', '1990-01-01T00:00:00Z', '2040-11-15T03:30:00Z']) {
      const date = new Date(iso);
      const ofDate = Equator(Body.Jupiter, date, observer, true, true);
      const j2000 = Equator(Body.Jupiter, date, observer, false, true);
      const got = ofDateToJ2000(ofDate.ra * 15, ofDate.dec, date);
      const err = separation(got.ra, got.dec, j2000.ra * 15, j2000.dec) * 3600;
      expect(err, iso).toBeLessThan(0.01);
    }
  });

  it('leaves J2000 input unchanged and moves of-date input by precession', () => {
    const date = new Date('2050-01-01T00:00:00Z');
    expect(toJ2000(10, 20, 'J2000', date)).toEqual({ ra: 10, dec: 20 });
    const moved = toJ2000(10, 20, 'date', date);
    // ~50″/yr × 50 yr of precession
    const sep = separation(10, 20, moved.ra, moved.dec) * 3600;
    expect(sep).toBeGreaterThan(1500);
    expect(sep).toBeLessThan(3500);
  });
});

describe('separation', () => {
  it('Mizar–Alcor ≈ 11.8′', () => {
    const mizar = [ra('13:23:55.5'), dec('+54:55:31')];
    const alcor = [ra('13:25:13.5'), dec('+54:59:17')];
    const arcmin = separation(mizar[0], mizar[1], alcor[0], alcor[1]) * 60;
    expect(arcmin).toBeGreaterThan(11.7);
    expect(arcmin).toBeLessThan(11.9);
  });

  it('is accurate for tiny and antipodal separations', () => {
    expect(separation(0, 0, 0, 1 / 3600) * 3600).toBeCloseTo(1, 9);
    expect(separation(10, 20, 190, -20)).toBeCloseTo(180, 9);
    expect(separation(359.9999, 0, 0.0001, 0) * 3600).toBeCloseTo(0.72, 6);
  });

  it('formats in ″ below 1′, ′ below 1°, else °', () => {
    expect(formatSeparation(30 / 3600)).toBe('30.0″');
    expect(formatSeparation(11.8 / 60)).toBe('11.80′');
    expect(formatSeparation(2.5)).toBe('2.500°');
  });
});
