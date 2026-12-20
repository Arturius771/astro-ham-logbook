/** Amateur bands from the ADIF 3.1 Band enumeration: name and frequency limits in MHz. */
export const BANDS: { band: string; lo: number; hi: number }[] = [
  { band: '2190m', lo: 0.1357, hi: 0.1378 },
  { band: '630m', lo: 0.472, hi: 0.479 },
  { band: '560m', lo: 0.501, hi: 0.504 },
  { band: '160m', lo: 1.8, hi: 2.0 },
  { band: '80m', lo: 3.5, hi: 4.0 },
  { band: '60m', lo: 5.06, hi: 5.45 },
  { band: '40m', lo: 7.0, hi: 7.3 },
  { band: '30m', lo: 10.1, hi: 10.15 },
  { band: '20m', lo: 14.0, hi: 14.35 },
  { band: '17m', lo: 18.068, hi: 18.168 },
  { band: '15m', lo: 21.0, hi: 21.45 },
  { band: '12m', lo: 24.89, hi: 24.99 },
  { band: '10m', lo: 28.0, hi: 29.7 },
  { band: '8m', lo: 40, hi: 45 },
  { band: '6m', lo: 50, hi: 54 },
  { band: '5m', lo: 54.000001, hi: 69.9 },
  { band: '4m', lo: 70, hi: 71 },
  { band: '2m', lo: 144, hi: 148 },
  { band: '1.25m', lo: 222, hi: 225 },
  { band: '70cm', lo: 420, hi: 450 },
  { band: '33cm', lo: 902, hi: 928 },
  { band: '23cm', lo: 1240, hi: 1300 },
  { band: '13cm', lo: 2300, hi: 2450 },
  { band: '9cm', lo: 3300, hi: 3500 },
  { band: '6cm', lo: 5650, hi: 5925 },
  { band: '3cm', lo: 10000, hi: 10500 },
  { band: '1.25cm', lo: 24000, hi: 24250 },
  { band: '6mm', lo: 47000, hi: 47200 },
  { band: '4mm', lo: 75500, hi: 81000 },
  { band: '2.5mm', lo: 119980, hi: 123000 },
  { band: '2mm', lo: 134000, hi: 149000 },
  { band: '1mm', lo: 241000, hi: 250000 },
  { band: 'submm', lo: 300000, hi: 7500000 },
];

/** The band for a frequency in MHz, or "" when it is outside every band. */
export function bandFor(freqMHz: number): string {
  return BANDS.find((b) => freqMHz >= b.lo && freqMHz <= b.hi)?.band ?? '';
}

/** Position of a band in the band list (for colours and sorting); unknown bands go last. */
export function bandIndex(band: string): number {
  const i = BANDS.findIndex((b) => b.band.toLowerCase() === band.toLowerCase());
  return i < 0 ? BANDS.length : i;
}

/** Number of pin colours (CSS tokens --band-0 … --band-7). */
export const BAND_COLOURS = 8;

/** Colour token index for a band. */
export function bandColour(band: string): number {
  return bandIndex(band) % BAND_COLOURS;
}

export const QSO_MODES = ['SSB', 'CW', 'FM', 'AM', 'FT8', 'FT4', 'RTTY', 'PSK31', 'other'] as const;
export type QsoMode = (typeof QSO_MODES)[number];

/** Propagation: ADIF PROP_MODE codes with labels. "" = not given. */
export const PROP_MODES: { value: string; label: string }[] = [
  { value: '', label: '—' },
  { value: 'SAT', label: 'Satellite' },
  { value: 'F2', label: 'F2 layer' },
  { value: 'ES', label: 'Sporadic E' },
  { value: 'TR', label: 'Tropospheric ducting' },
  { value: 'LOS', label: 'Line of sight' },
  { value: 'MS', label: 'Meteor scatter' },
  { value: 'EME', label: 'Earth-Moon-Earth' },
  { value: 'AUR', label: 'Aurora' },
  { value: 'BS', label: 'Backscatter' },
  { value: 'GWAVE', label: 'Ground wave' },
  { value: 'TEP', label: 'Trans-equatorial' },
  { value: 'RPT', label: 'Repeater' },
];

export const propLabel = (v: string) => PROP_MODES.find((p) => p.value === v)?.label ?? v;

/** ADIF QSL_SENT / QSL_RCVD values. "" = not given. */
export const QSL_VALUES: { value: string; label: string }[] = [
  { value: '', label: '—' },
  { value: 'Y', label: 'Yes' },
  { value: 'N', label: 'No' },
  { value: 'R', label: 'Requested' },
  { value: 'Q', label: 'Queued' },
  { value: 'I', label: 'Ignore' },
];

export const DOWNLINK_MODES: { value: string; label: string }[] = [
  { value: 'telemetry', label: 'Telemetry' },
  { value: 'packet', label: 'Packet/APRS' },
  { value: 'cw-beacon', label: 'CW beacon' },
  { value: 'voice', label: 'Voice' },
  { value: 'sstv', label: 'SSTV' },
  { value: 'imagery', label: 'Imagery' },
  { value: 'other', label: 'Other' },
];

/** Largest downlink file, bytes. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export type FileKind = 'image' | 'text' | 'audio';

/** What a downlink file is shown as, from its MIME type or extension; null when not accepted. */
export function fileKind(type: string, name: string): FileKind | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (
    /^image\/(jpeg|png|webp|gif|bmp)$/.test(type) ||
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'].includes(ext)
  )
    return 'image';
  if (type.startsWith('audio/') || ['wav', 'mp3', 'ogg', 'flac', 'm4a', 'opus'].includes(ext)) return 'audio';
  if (
    type.startsWith('text/') ||
    type === 'application/json' ||
    ['txt', 'csv', 'tsv', 'log', 'json'].includes(ext)
  )
    return 'text';
  return null;
}
