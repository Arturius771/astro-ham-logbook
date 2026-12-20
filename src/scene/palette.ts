import { useMemo } from 'react';
import { useUi } from '../state/ui';

const KEYS = [
  'bg',
  'ocean',
  'land',
  'coast',
  'rim',
  'sky-grid',
  'equator',
  'ecliptic',
  'graticule',
  'terminator',
  'site',
  'obs',
  'estimate',
  'track',
  'ref',
  'connector',
  'catalogue',
  'dso',
  'body',
  'orbit',
  'orbit-old',
  'orbit-new',
  'qso-path',
  'grid',
  'band-0',
  'band-1',
  'band-2',
  'band-3',
  'band-4',
  'band-5',
  'band-6',
  'band-7',
  'text',
  'muted',
  'border',
  'accent',
] as const;

export type Palette = Record<(typeof KEYS)[number], string>;

/** Scene colours, read from the CSS design tokens so night mode swaps them too. */
export function usePalette(): Palette {
  const night = useUi((s) => s.night);
  return useMemo(() => {
    void night; // re-read tokens whenever the mode changes
    const css = getComputedStyle(document.documentElement);
    const out = {} as Palette;
    for (const k of KEYS) out[k] = css.getPropertyValue(`--${k}`).trim();
    return out;
  }, [night]);
}
