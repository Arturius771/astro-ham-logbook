import { describe, expect, it } from 'vitest';
import { formatDec, formatHours, formatRa, formatUtc } from '../src/lib/format';

describe('sexagesimal formatting', () => {
  it('formats hours', () => {
    expect(formatHours(13 + 10 / 60 + 46.1351 / 3600)).toBe('13:10:46');
    expect(formatHours(-1)).toBe('23:00:00');
    expect(formatHours(23.99999999)).toBe('00:00:00');
  });
  it('formats RA in degrees', () => {
    expect(formatRa(279.2347)).toBe('18:36:56.3');
  });
  it('formats Dec keeping a negative zero degree sign', () => {
    expect(formatDec(-0.5)).toBe('-00:30:00');
    expect(formatDec(38.7837)).toBe('+38:47:01');
  });
  it('formats UTC', () => {
    expect(formatUtc(new Date(Date.UTC(2024, 0, 2, 3, 4, 5)))).toBe('2024-01-02 03:04:05 UTC');
  });
});
