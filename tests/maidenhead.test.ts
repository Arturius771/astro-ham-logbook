import { describe, expect, it } from 'vitest';
import { toMaidenhead } from '../src/lib/maidenhead';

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
});
