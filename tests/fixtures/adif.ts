/** Deterministic ADIF test data (test-only fixture). */

export const ADIF_FIELDS = [
  'CALL',
  'QSO_DATE',
  'TIME_ON',
  'FREQ',
  'BAND',
  'MODE',
  'SUBMODE',
  'RST_SENT',
  'RST_RCVD',
  'GRIDSQUARE',
  'LAT',
  'LON',
  'NAME',
  'QTH',
  'TX_PWR',
  'PROP_MODE',
  'SAT_NAME',
  'QSL_SENT',
  'QSL_RCVD',
  'COMMENT',
] as const;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const PREFIXES = ['EI', 'G', 'DL', 'F', 'K', 'W', 'JA', 'VK', 'ZL', 'PY', 'LU', 'ZS', 'VE', 'OH', 'SM', 'UA'];
const NAMES = ['Pat', 'Ann', 'Jo', 'Sam', 'Lee', 'Kim', 'Max', 'Eva'];
const SLOTS: { freq: string; band: string; mode: string; submode?: string }[] = [
  { freq: '14.074', band: '20m', mode: 'FT8' },
  { freq: '7.0475', band: '40m', mode: 'MFSK', submode: 'FT4' },
  { freq: '3.573', band: '80m', mode: 'FT8' },
  { freq: '21.2', band: '15m', mode: 'SSB' },
  { freq: '28.02', band: '10m', mode: 'CW' },
  { freq: '145.5', band: '2m', mode: 'FM' },
  { freq: '14.07', band: '20m', mode: 'PSK', submode: 'PSK31' },
  { freq: '14.08', band: '20m', mode: 'RTTY' },
  { freq: '29.0', band: '10m', mode: 'AM' },
  { freq: '10.136', band: '30m', mode: 'FT8' },
];

const f = (name: string, v: string) => (v ? `<${name}:${v.length}>${v}` : '');

function loc(deg: number, axis: 'lat' | 'lon') {
  const h = axis === 'lat' ? (deg < 0 ? 'S' : 'N') : deg < 0 ? 'W' : 'E';
  const a = Math.abs(deg);
  const d = Math.floor(a);
  const m = (a - d) * 60;
  return `${h}${String(d).padStart(3, '0')} ${m.toFixed(3).padStart(6, '0')}`;
}

function grid(lat: number, lon: number) {
  const x = lon + 180;
  const y = lat + 90;
  return (
    String.fromCharCode(65 + Math.floor(x / 20), 65 + Math.floor(y / 10)) +
    `${Math.floor((x % 20) / 2)}${Math.floor(y % 10)}` +
    String.fromCharCode(97 + Math.floor((x % 2) * 12), 97 + Math.floor((y % 1) * 24))
  );
}

/** An .adi file with n contacts using every imported field. Every 50th has no location. */
export function makeAdifFixture(n: number, seed = 7): string {
  const r = rng(seed);
  const out = ['Test fixture\n<ADIF_VER:5>3.1.4<EOH>\n'];
  const t0 = Date.UTC(2025, 0, 1);
  for (let i = 0; i < n; i++) {
    const s = SLOTS[i % SLOTS.length];
    const sat = i % 25 === 3;
    const call = `${PREFIXES[i % PREFIXES.length]}${1 + (i % 9)}${String.fromCharCode(65 + (i % 26), 65 + ((i * 7) % 26), 65 + ((i * 11) % 26))}`;
    const when = new Date(t0 + Math.floor(r() * 365 * 86400) * 1000).toISOString();
    const lat = Math.round((r() * 140 - 70) * 1e3) / 1e3;
    const lon = Math.round((r() * 359.8 - 179.9) * 1e3) / 1e3;
    const noLoc = i % 50 === 49;
    const useLatLon = i % 3 === 1;
    out.push(
      [
        f('CALL', call),
        f('QSO_DATE', when.slice(0, 10).replaceAll('-', '')),
        f('TIME_ON', when.slice(11, 19).replaceAll(':', '')),
        f('FREQ', sat ? '145.96' : s.freq),
        f('BAND', sat ? '2m' : s.band),
        f('MODE', sat ? 'FM' : s.mode),
        f('SUBMODE', sat ? '' : (s.submode ?? '')),
        f('RST_SENT', s.mode === 'CW' ? '599' : '59'),
        f('RST_RCVD', s.mode === 'CW' ? '579' : '57'),
        f('GRIDSQUARE', noLoc || useLatLon ? '' : grid(lat, lon)),
        f('LAT', !noLoc && useLatLon ? loc(lat, 'lat') : ''),
        f('LON', !noLoc && useLatLon ? loc(lon, 'lon') : ''),
        f('NAME', NAMES[i % NAMES.length]),
        f('QTH', i % 4 === 0 ? `Town ${i}` : ''),
        f('TX_PWR', i % 5 === 0 ? '' : String([5, 10, 50, 100][i % 4])),
        f('PROP_MODE', sat ? 'SAT' : i % 7 === 0 ? 'F2' : ''),
        f('SAT_NAME', sat ? 'AO-91' : ''),
        f('QSL_SENT', ['Y', 'N', '', 'R'][i % 4]),
        f('QSL_RCVD', ['', 'Y', 'N', 'Q'][i % 4]),
        f('COMMENT', i % 6 === 0 ? `Contact ${i}: 73 <tnx> & gl` : ''),
      ].join(' ') + '<EOR>\n',
    );
  }
  return out.join('');
}
