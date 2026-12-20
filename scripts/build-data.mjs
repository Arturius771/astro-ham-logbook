// Regenerates the bundled reference JSON (SPEC §7.1) in public/data/.
//
// Sources (both CC BY-SA 4.0, see the About page):
//   - HYG database v4.1 (astronexus/HYG-Database): stars with V ≤ 6.5, J2000, with proper motion.
//   - OpenNGC (mattiaverga/OpenNGC): NGC/IC objects plus the addendum's Messier objects.
// Downloads are pinned to commits and cached in scripts/.cache/.
//
// Usage: npm run data:build

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(root, 'scripts', '.cache');
const outDir = join(root, 'public', 'data');

const HYG_COMMIT = 'c7f7f883fe678cc7680169a50ccd7dcc49b060ce';
const OPENNGC_COMMIT = 'd839b002484f4de9b3c3ead060df2bf12bc1e072';

const SOURCES = {
  hyg: `https://raw.githubusercontent.com/astronexus/HYG-Database/${HYG_COMMIT}/hyg/CURRENT/hygdata_v41.csv`,
  ngc: `https://raw.githubusercontent.com/mattiaverga/OpenNGC/${OPENNGC_COMMIT}/database_files/NGC.csv`,
  addendum: `https://raw.githubusercontent.com/mattiaverga/OpenNGC/${OPENNGC_COMMIT}/database_files/addendum.csv`,
};

const MAG_LIMIT = 6.5;

async function fetchCached(name, url) {
  const file = join(cacheDir, `${name}.csv`);
  if (existsSync(file)) return readFile(file, 'utf8');
  console.log(`Downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const text = await res.text();
  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, text);
  return text;
}

/** Minimal CSV parser: handles quoted fields with commas and doubled quotes. */
function parseCsv(text, sep) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  const header = rows.shift();
  return rows
    .filter((r) => r.length > 1)
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

const round = (x, d) => Number(Number(x).toFixed(d));

function buildStars(text) {
  const rows = parseCsv(text, ',');
  const out = [];
  for (const r of rows) {
    if (r.id === '0') continue; // the Sun
    const mag = Number(r.mag);
    if (!(mag <= MAG_LIMIT)) continue;
    // Bayer/Flamsteed, e.g. "3Alp Lyr" → "Alp Lyr" and "3 Lyr".
    const bayer = r.bayer && r.con ? `${r.bayer} ${r.con}` : '';
    const flam = r.flam && r.con ? `${r.flam} ${r.con}` : '';
    out.push([
      round(Number(r.ra) * 15, 6), // RA, degrees (J2000, epoch 2000)
      round(Number(r.dec), 6), // Dec, degrees
      round(mag, 2),
      round(Number(r.pmra) || 0, 2), // μα·cos δ, mas/yr
      round(Number(r.pmdec) || 0, 2), // μδ, mas/yr
      r.hip ? Number(r.hip) : 0,
      r.hd ? Number(r.hd) : 0,
      r.hr ? Number(r.hr) : 0,
      r.proper || '',
      bayer,
      flam,
    ]);
  }
  out.sort((a, b) => a[2] - b[2]);
  return {
    source: `HYG database v4.1 (${HYG_COMMIT.slice(0, 7)}), V ≤ ${MAG_LIMIT}`,
    fields: ['ra', 'dec', 'mag', 'pmra', 'pmdec', 'hip', 'hd', 'hr', 'proper', 'bayer', 'flam'],
    rows: out,
  };
}

function sexToDeg(text, hours) {
  const m = /^([+-]?)(\d+):(\d+):([\d.]+)$/.exec(text.trim());
  if (!m) return null;
  const v = Number(m[2]) + Number(m[3]) / 60 + Number(m[4]) / 3600;
  return (m[1] === '-' ? -v : v) * (hours ? 15 : 1);
}

/** "NGC0224" → "NGC 224", "IC0434" → "IC 434", "Mel022" → "Mel 22". */
function displayName(name) {
  const m = /^([A-Za-z]+)0*(\d+)(.*)$/.exec(name);
  return m ? `${m[1]} ${m[2]}${m[3]}` : name;
}

function buildDso(ngcText, addText) {
  const out = [];
  const add = (r, onlyMessier) => {
    if (r.Type === 'Dup' || r.Type === 'NonEx') return;
    if (onlyMessier && !r.M) return;
    const ra = sexToDeg(r.RA, true);
    const dec = sexToDeg(r.Dec, false);
    if (ra === null || dec === null) return;
    const vmag = r['V-Mag'] || r['B-Mag'];
    out.push([
      displayName(r.Name),
      r.Type,
      round(ra, 5),
      round(dec, 5),
      vmag ? round(Number(vmag), 1) : null,
      r.M ? Number(r.M) : 0,
      r['Common names'] || '',
    ]);
  };
  for (const r of parseCsv(ngcText, ';')) add(r, false);
  for (const r of parseCsv(addText, ';')) add(r, true);
  return {
    source: `OpenNGC (${OPENNGC_COMMIT.slice(0, 7)})`,
    fields: ['name', 'type', 'ra', 'dec', 'mag', 'messier', 'common'],
    rows: out,
  };
}

const [hyg, ngc, addendum] = await Promise.all([
  fetchCached('hyg', SOURCES.hyg),
  fetchCached('ngc', SOURCES.ngc),
  fetchCached('addendum', SOURCES.addendum),
]);

const stars = buildStars(hyg);
const dso = buildDso(ngc, addendum);
await mkdir(outDir, { recursive: true });
const starsJson = JSON.stringify(stars);
const dsoJson = JSON.stringify(dso);
await writeFile(join(outDir, 'stars.json'), starsJson);
await writeFile(join(outDir, 'dso.json'), dsoJson);
const messier = new Set(dso.rows.map((r) => r[5]).filter(Boolean));
console.log(
  `stars.json: ${stars.rows.length} stars, ${(starsJson.length / 1024).toFixed(0)} KB; ` +
    `dso.json: ${dso.rows.length} objects (${messier.size} Messier), ${(dsoJson.length / 1024).toFixed(0)} KB`,
);
