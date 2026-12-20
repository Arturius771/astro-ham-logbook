import type { Contact, QsoModeValue } from '../db/db';
import { bandFor } from './ham';
import { parseMaidenhead } from './maidenhead';

/** The contact fields that ADIF carries (everything but ids, my site, the satellite link and timestamps). */
export type AdifContact = Omit<Contact, 'id' | 'siteId' | 'satId' | 'createdAt' | 'updatedAt'>;

export interface AdifRecord {
  /** Field names upper-cased. */
  fields: Record<string, string>;
}

/** Split ADI text into header fields and records. Field lengths count characters. */
export function parseAdi(text: string): { header: Record<string, string>; records: AdifRecord[] } {
  const header: Record<string, string> = {};
  const records: AdifRecord[] = [];
  let i = 0;
  // A header is present when the file does not start with "<".
  let inHeader = text.trimStart()[0] !== '<' && /<eoh>/i.test(text);
  let cur: Record<string, string> = {};
  const tag = /<([^:<>]+)(?::(\d+)(?::[^>]*)?)?>/g;
  while (i < text.length) {
    tag.lastIndex = i;
    const m = tag.exec(text);
    if (!m) break;
    const name = m[1].trim().toUpperCase();
    i = m.index + m[0].length;
    if (name === 'EOH') {
      inHeader = false;
      cur = {};
      continue;
    }
    if (name === 'EOR') {
      if (!inHeader) records.push({ fields: cur });
      cur = {};
      continue;
    }
    if (m[2] === undefined) continue;
    const len = Number(m[2]);
    const value = text.slice(i, i + len);
    i += len;
    if (inHeader) header[name] = value;
    else cur[name] = value;
  }
  return { header, records };
}

/** ADIF location "XDDD MM.MMM" → signed degrees, or null. */
export function parseAdifLocation(v: string, axis: 'lat' | 'lon'): number | null {
  const m = v.trim().match(/^([NSEW])(\d{3}) (\d{2}(?:\.\d+)?)$/i);
  if (!m) return null;
  const h = m[1].toUpperCase();
  if (axis === 'lat' ? !'NS'.includes(h) : !'EW'.includes(h)) return null;
  const deg = Number(m[2]);
  const min = Number(m[3]);
  if (min >= 60) return null;
  const val = deg + min / 60;
  if (val > (axis === 'lat' ? 90 : 180)) return null;
  return h === 'S' || h === 'W' ? -val : val;
}

/** Signed degrees → ADIF location "XDDD MM.MMM". */
export function formatAdifLocation(deg: number, axis: 'lat' | 'lon'): string {
  const h = axis === 'lat' ? (deg < 0 ? 'S' : 'N') : deg < 0 ? 'W' : 'E';
  let whole = Math.floor(Math.abs(deg));
  let min = Math.round((Math.abs(deg) - whole) * 60 * 1000) / 1000;
  if (min >= 60) {
    whole += 1;
    min = 0;
  }
  return `${h}${String(whole).padStart(3, '0')} ${min.toFixed(3).padStart(6, '0')}`;
}

const MODES: QsoModeValue[] = ['SSB', 'CW', 'FM', 'AM', 'FT8', 'FT4', 'RTTY', 'PSK31'];

/** ADIF MODE (+ SUBMODE) → app mode. FT4 and PSK31 are submodes of MFSK and PSK in ADIF 3. */
function modeFrom(mode: string, submode: string): { mode: QsoModeValue; modeOther: string } {
  const m = mode.trim().toUpperCase();
  const s = submode.trim().toUpperCase();
  if (m === 'MFSK' && s === 'FT4') return { mode: 'FT4', modeOther: '' };
  if (m === 'PSK' && s === 'PSK31') return { mode: 'PSK31', modeOther: '' };
  if ((MODES as string[]).includes(m)) return { mode: m as QsoModeValue, modeOther: '' };
  return { mode: 'other', modeOther: s ? `${m}/${s}` : m };
}

function modeTo(c: Pick<Contact, 'mode' | 'modeOther'>): [string, string] {
  if (c.mode === 'FT4') return ['MFSK', 'FT4'];
  if (c.mode === 'PSK31') return ['PSK', 'PSK31'];
  if (c.mode === 'other') {
    const [m, s = ''] = c.modeOther.split('/');
    return [m.toUpperCase(), s.toUpperCase()];
  }
  return [c.mode, ''];
}

export interface ImportRow {
  /** 1-based record number in the file. */
  n: number;
  call: string;
  contact: AdifContact | null;
  errors: string[];
}

/** Convert one ADIF record to contact fields, collecting row errors. */
export function recordToContact(r: AdifRecord): { contact: AdifContact | null; errors: string[] } {
  const f = r.fields;
  const g = (k: string) => (f[k] ?? '').trim();
  const errors: string[] = [];

  const call = g('CALL').toUpperCase();
  if (!call) errors.push('CALL missing');

  let timeOn = '';
  const date = g('QSO_DATE');
  const time = g('TIME_ON');
  if (!/^\d{8}$/.test(date)) errors.push('QSO_DATE missing or invalid');
  else if (!/^\d{4}(\d\d)?$/.test(time)) errors.push('TIME_ON missing or invalid');
  else {
    const iso = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4, 6) || '00'}Z`;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 19) !== iso.slice(0, 19))
      errors.push('QSO_DATE or TIME_ON invalid');
    else timeOn = d.toISOString();
  }

  let freq: number | null = null;
  if (g('FREQ')) {
    freq = Number(g('FREQ'));
    if (!Number.isFinite(freq) || freq <= 0) {
      errors.push('FREQ invalid');
      freq = null;
    }
  }
  const band = g('BAND').toLowerCase() || (freq !== null ? bandFor(freq) : '');
  if (freq === null && !g('BAND') && !errors.includes('FREQ invalid')) errors.push('FREQ and BAND missing');

  if (!g('MODE')) errors.push('MODE missing');
  const { mode, modeOther } = modeFrom(g('MODE'), g('SUBMODE'));

  let grid = '';
  if (g('GRIDSQUARE')) {
    const p = parseMaidenhead(g('GRIDSQUARE'));
    if (!p) errors.push('GRIDSQUARE invalid');
    else grid = p.locator;
  }
  let lat: number | null = null;
  let lon: number | null = null;
  if (g('LAT') || g('LON')) {
    lat = parseAdifLocation(g('LAT'), 'lat');
    lon = parseAdifLocation(g('LON'), 'lon');
    if (lat === null || lon === null) {
      errors.push('LAT/LON invalid');
      lat = lon = null;
    }
  }

  let power: number | null = null;
  if (g('TX_PWR')) {
    power = Number(g('TX_PWR'));
    if (!Number.isFinite(power) || power < 0) {
      errors.push('TX_PWR invalid');
      power = null;
    }
  }

  if (errors.length) return { contact: null, errors };
  return {
    contact: {
      call,
      timeOn,
      freq,
      band,
      mode,
      modeOther,
      rstSent: g('RST_SENT'),
      rstRcvd: g('RST_RCVD'),
      grid,
      lat,
      lon,
      name: g('NAME'),
      qth: g('QTH'),
      power,
      prop: g('PROP_MODE').toUpperCase(),
      satName: g('SAT_NAME'),
      notes: f.COMMENT ?? '',
      qslSent: g('QSL_SENT').toUpperCase(),
      qslRcvd: g('QSL_RCVD').toUpperCase(),
    },
    errors,
  };
}

/** Parse an .adi file into preview rows. */
export function importRows(text: string): ImportRow[] {
  return parseAdi(text).records.map((r, i) => {
    const { contact, errors } = recordToContact(r);
    return { n: i + 1, call: (r.fields.CALL ?? '').trim().toUpperCase(), contact, errors };
  });
}

const field = (name: string, value: string) => (value === '' ? '' : `<${name}:${value.length}>${value} `);

/** Shortest decimal text for a number (no exponent for normal amateur frequencies). */
const num = (n: number) => String(Number(n.toPrecision(12)));

export interface ExportContact extends AdifContact {
  /** Satellite name to write as SAT_NAME (the linked object's, else satName). */
  satNameOut?: string;
  /** MY_GRIDSQUARE for this contact (from its site). */
  myGrid?: string;
}

/** One ADIF record line. */
export function contactToAdif(c: ExportContact, stationCall: string): string {
  const d = c.timeOn;
  const [mode, submode] = modeTo(c);
  return (
    [
      field('CALL', c.call),
      field('QSO_DATE', d.slice(0, 10).replaceAll('-', '')),
      field('TIME_ON', d.slice(11, 19).replaceAll(':', '')),
      c.freq !== null ? field('FREQ', num(c.freq)) : '',
      field('BAND', c.band),
      field('MODE', mode),
      field('SUBMODE', submode),
      field('RST_SENT', c.rstSent),
      field('RST_RCVD', c.rstRcvd),
      field('GRIDSQUARE', c.grid),
      c.lat !== null && c.lon !== null ? field('LAT', formatAdifLocation(c.lat, 'lat')) : '',
      c.lat !== null && c.lon !== null ? field('LON', formatAdifLocation(c.lon, 'lon')) : '',
      field('NAME', c.name),
      field('QTH', c.qth),
      c.power !== null ? field('TX_PWR', num(c.power)) : '',
      field('PROP_MODE', c.prop),
      field('SAT_NAME', c.satNameOut ?? c.satName),
      field('QSL_SENT', c.qslSent),
      field('QSL_RCVD', c.qslRcvd),
      field('COMMENT', c.notes),
      field('STATION_CALLSIGN', stationCall.trim().toUpperCase()),
      field('MY_GRIDSQUARE', c.myGrid ?? ''),
    ].join('') + '<EOR>'
  );
}

/** A whole ADI file (ADIF 3.1.4). `now` is the creation time. */
export function buildAdi(contacts: ExportContact[], stationCall: string, now: Date): string {
  const ts = now.toISOString();
  const head =
    'Astro & Ham Logbook ADIF export\n' +
    field('ADIF_VER', '3.1.4') +
    field('PROGRAMID', 'Astro-Ham-Logbook') +
    field(
      'CREATED_TIMESTAMP',
      `${ts.slice(0, 10).replaceAll('-', '')} ${ts.slice(11, 19).replaceAll(':', '')}`,
    ) +
    '<EOH>\n';
  return head + contacts.map((c) => contactToAdif(c, stationCall)).join('\n') + '\n';
}
