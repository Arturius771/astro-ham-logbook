import { describe, expect, it } from 'vitest';
import {
  buildAdi,
  formatAdifLocation,
  importRows,
  parseAdi,
  parseAdifLocation,
  type AdifContact,
} from '../src/lib/adif';
import { makeAdifFixture, ADIF_FIELDS } from './fixtures/adif';

const base: AdifContact = {
  call: 'EI2XYZ',
  timeOn: '2026-03-04T05:06:07.000Z',
  freq: 14.074,
  band: '20m',
  mode: 'FT8',
  modeOther: '',
  rstSent: '-10',
  rstRcvd: '-12',
  grid: 'IO63ui',
  lat: null,
  lon: null,
  name: 'Pat',
  qth: 'Dublin',
  power: 50,
  prop: 'F2',
  satName: '',
  notes: 'first <contact> & more',
  qslSent: 'Y',
  qslRcvd: 'R',
};

describe('ADIF', () => {
  it('parses a header, field lengths and case-insensitive tags', () => {
    const text =
      'Some header text\n<adif_ver:5>3.1.4 <eoh>\n<call:4>K1AB<qso_date:8>20260101<time_on:4>1200<freq:6>14.074<mode:3>FT8<eor>\n';
    const { header, records } = parseAdi(text);
    expect(header.ADIF_VER).toBe('3.1.4');
    expect(records).toHaveLength(1);
    expect(records[0].fields).toMatchObject({ CALL: 'K1AB', TIME_ON: '1200', FREQ: '14.074' });
  });

  it('reads and writes ADIF locations', () => {
    expect(parseAdifLocation('N053 21.000', 'lat')).toBeCloseTo(53.35, 9);
    expect(parseAdifLocation('W006 17.400', 'lon')).toBeCloseTo(-6.29, 9);
    expect(parseAdifLocation('E006 17.400', 'lat')).toBeNull();
    expect(formatAdifLocation(53.35, 'lat')).toBe('N053 21.000');
    expect(formatAdifLocation(-6.29, 'lon')).toBe('W006 17.400');
    expect(formatAdifLocation(-0.0001, 'lon')).toBe('W000 00.006');
  });

  it('round-trips contacts through export and import', () => {
    const list: AdifContact[] = [
      base,
      { ...base, call: 'W1AW', mode: 'FT4', grid: '', lat: 41.714775, lon: -72.72726, notes: '' },
      {
        ...base,
        call: 'JA1XYZ',
        mode: 'PSK31',
        prop: 'SAT',
        satName: 'AO-91',
        power: null,
        freq: 145.96,
        band: '2m',
      },
      { ...base, call: 'VK2ABC', mode: 'other', modeOther: 'JT65', freq: null, band: '40m' },
      { ...base, call: 'DL1ABC', mode: 'other', modeOther: 'DIGITALVOICE/FREEDV', qslSent: '', qslRcvd: '' },
    ];
    const adi = buildAdi(list, 'ei9zz', new Date('2026-05-01T00:00:00Z'));
    expect(adi).toContain('<STATION_CALLSIGN:5>EI9ZZ');
    expect(adi).toContain('<MODE:4>MFSK <SUBMODE:3>FT4');
    const rows = importRows(adi);
    expect(rows.every((r) => r.errors.length === 0)).toBe(true);
    const back = rows.map((r) => r.contact!);
    // Lat/lon are written to 0.001′ (ADIF location format).
    expect(back[1].lat).toBeCloseTo(41.714775, 4);
    expect(back[1].lon).toBeCloseTo(-72.72726, 4);
    expect(back.map((c, i) => (i === 1 ? { ...c, lat: list[1].lat, lon: list[1].lon } : c))).toEqual(list);
  });

  it('reports row errors and keeps rows without a location', () => {
    const rows = importRows(
      [
        '<CALL:4>K1AB<QSO_DATE:8>20260101<TIME_ON:6>120000<FREQ:5>7.074<MODE:3>FT8<EOR>',
        '<QSO_DATE:8>20260101<TIME_ON:4>1200<FREQ:5>7.074<MODE:3>FT8<EOR>',
        '<CALL:4>K1AC<QSO_DATE:8>20261301<TIME_ON:4>1200<FREQ:5>7.074<MODE:3>FT8<EOR>',
        '<CALL:4>K1AD<QSO_DATE:8>20260101<TIME_ON:4>1200<MODE:2>CW<EOR>',
        '<CALL:4>K1AE<QSO_DATE:8>20260101<TIME_ON:4>1200<FREQ:5>7.074<MODE:2>CW<GRIDSQUARE:4>ZZ99<EOR>',
      ].join('\n'),
    );
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].contact).toMatchObject({
      grid: '',
      lat: null,
      band: '40m',
      timeOn: '2026-01-01T12:00:00.000Z',
    });
    expect(rows[1].errors).toContain('CALL missing');
    expect(rows[2].errors).toContain('QSO_DATE or TIME_ON invalid');
    expect(rows[3].errors).toContain('FREQ and BAND missing');
    expect(rows[4].errors).toContain('GRIDSQUARE invalid');
  });

  it('imports the 500-QSO fixture losslessly', () => {
    const text = makeAdifFixture(500);
    const src = parseAdi(text).records;
    const rows = importRows(text);
    expect(rows).toHaveLength(500);
    expect(rows.filter((r) => r.errors.length)).toEqual([]);
    const again = parseAdi(
      buildAdi(
        rows.map((r) => r.contact!),
        '',
        new Date(),
      ),
    ).records;
    for (let i = 0; i < 500; i++) {
      for (const f of ADIF_FIELDS) {
        const a = src[i].fields[f] ?? '';
        const b = again[i].fields[f] ?? '';
        if (f === 'FREQ' || f === 'TX_PWR') expect(Number(b)).toBe(Number(a));
        else if (f === 'BAND') expect(b.toLowerCase()).toBe(a.toLowerCase());
        else expect(b).toBe(a);
      }
    }
  });
});
