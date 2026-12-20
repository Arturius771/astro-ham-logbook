import { describe, expect, it } from 'vitest';
import { isContactLocator, parseMaidenhead, toMaidenhead } from '../src/lib/maidenhead';

describe('Maidenhead locator', () => {
  it('encodes Dublin as IO63ui', () => {
    expect(toMaidenhead(53.35, -6.29)).toBe('IO63ui');
  });
  it('handles the edges', () => {
    expect(toMaidenhead(-90, -180)).toBe('AA00aa');
    expect(toMaidenhead(90, 180)).toBe('RR99xx');
  });
  it('rejects out-of-range input', () => {
    expect(() => toMaidenhead(91, 0)).toThrow(RangeError);
    expect(() => toMaidenhead(0, NaN)).toThrow(RangeError);
  });

  it('decodes IO63ui to about 53.35°N 6.29°W', () => {
    const p = parseMaidenhead('IO63ui')!;
    expect(p.lat).toBeCloseTo(53.35, 1);
    expect(p.lon).toBeCloseTo(-6.29, 1);
    expect(Math.abs(p.lat - 53.35)).toBeLessThan(0.03);
    expect(Math.abs(p.lon - -6.29)).toBeLessThan(0.05);
    expect(p.locator).toBe('IO63ui');
  });
  it('decodes 4 and 8 characters to the centre of the square', () => {
    expect(parseMaidenhead('io63')).toEqual({ lat: 53.5, lon: -7, locator: 'IO63' });
    const p8 = parseMaidenhead('IO63UI12')!;
    expect(p8.locator).toBe('IO63ui12');
    expect(p8.lon).toBeCloseTo(-180 + 8 * 20 + 6 * 2 + (20 * 2) / 24 + (1 * 2) / 240 + 1 / 240, 6);
    expect(p8.lat).toBeCloseTo(-90 + 14 * 10 + 3 + 8 / 24 + 2 / 240 + 0.5 / 240, 6);
    expect(toMaidenhead(p8.lat, p8.lon)).toBe('IO63ui');
  });
  it('round-trips with toMaidenhead', () => {
    for (const loc of ['AA00aa', 'RR99xx', 'FN31pr', 'PM95vq', 'JJ00aa']) {
      const p = parseMaidenhead(loc)!;
      expect(toMaidenhead(p.lat, p.lon)).toBe(loc);
    }
  });
  it('rejects invalid input', () => {
    for (const bad of ['', 'IO6', 'SA00', 'IO63uz', 'IO63ui1', 'IO63ui1a', 'I063', 'IO63 ui', '12AB'])
      expect(parseMaidenhead(bad)).toBeNull();
    expect(isContactLocator('IO')).toBe(false);
    expect(isContactLocator('IO63')).toBe(true);
    expect(isContactLocator('IO63ui')).toBe(true);
    expect(isContactLocator('IO63ui12')).toBe(true);
  });
});
