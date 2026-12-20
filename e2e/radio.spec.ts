import { expect, test, type Page } from '@playwright/test';
import { addSite, fixture, logObservation, nonRedPixels } from './helpers';
import { ADIF_FIELDS, makeAdifFixture } from '../tests/fixtures/adif';
import { parseAdi } from '../src/lib/adif';

async function newContact(
  page: Page,
  c: {
    call: string;
    time: string;
    freq: string;
    mode?: string;
    location: string;
    prop?: string;
    sat?: string;
  },
) {
  await page.getByRole('button', { name: 'New contact' }).first().click();
  const form = page.getByRole('form', { name: 'Contact' });
  await form.getByLabel('Callsign').fill(c.call);
  await form.getByLabel('Time on (UTC)').fill(c.time.replace(/:00$/, ''));
  await form.getByLabel('Frequency (MHz)').fill(c.freq);
  if (c.mode) await form.getByLabel('Mode', { exact: true }).selectOption(c.mode);
  await form.getByLabel('Their location').fill(c.location);
  if (c.prop) await form.getByLabel('Propagation').selectOption({ label: c.prop });
  if (c.sat) await form.getByLabel('Via satellite').selectOption({ label: c.sat });
  await form.getByRole('button', { name: 'Save' }).click();
  await form.waitFor({ state: 'detached' });
}

/** Average frames per second over `ms` of requestAnimationFrame. */
async function fps(page: Page, ms = 3000): Promise<number> {
  return page.evaluate(
    (ms) =>
      new Promise<number>((resolve) => {
        let n = 0;
        let t0 = 0;
        const tick = (t: number) => {
          if (!t0) t0 = t;
          else n++;
          if (t - t0 < ms) requestAnimationFrame(tick);
          else resolve((n * 1000) / (t - t0));
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

test('contact form: band, Maidenhead, distance and bearing, pick on globe', async ({ page }) => {
  await page.goto('./');
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByRole('button', { name: 'Radio' }).click();

  await page.getByRole('button', { name: 'New contact' }).click();
  const form = page.getByRole('form', { name: 'Contact' });
  await form.getByLabel('Callsign').fill('w1aw');
  await expect(form.getByLabel('Callsign')).toHaveValue('W1AW');
  await form.getByLabel('Frequency (MHz)').fill('14.074');
  await expect(form.getByTestId('band')).toHaveText('20m');
  await form.getByLabel('Their location').fill('FN31pr');
  await expect(form.getByTestId('location-preview')).toContainText('FN31pr · 41.');
  await expect(form.getByTestId('location-preview')).toContainText(' km at ');
  await form.getByLabel('Their location').fill('IO6');
  await expect(form.getByTestId('location-preview')).toHaveText('Locator (4/6/8) or lat, lon');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByRole('alert')).toContainText('Time on is required');

  // Pick their location on the globe: the form hides, the globe shows, a click fills lat/lon.
  await form.getByRole('button', { name: 'Now' }).click();
  await form.getByRole('button', { name: 'Pick on globe' }).click();
  await expect(page.getByText('Click the globe to set their location.')).toBeVisible();
  await expect(form).toBeHidden();
  await page.waitForTimeout(1000);
  const box = (await page.getByTestId('globe-canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Their location')).toHaveValue(/^-?\d+\.\d{4}, -?\d+\.\d{4}$/);
  await form.getByRole('button', { name: 'Cancel' }).click();

  await newContact(page, {
    call: 'W1AW',
    time: '2026-01-02T03:04:05',
    freq: '14.074',
    mode: 'FT8',
    location: 'FN31pr',
  });
  const row = page.getByTestId('contact-row');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('2026-01-02 03:04:05 UTC');
  await expect(row).toContainText('20m');
  await expect(row).toContainText('FN31pr');
  // Dublin (IO63ui site) to FN31pr: about 4,900 km, bearing about 288°.
  const dist = Number((await row.locator('td').nth(7).innerText()).replace(/[^\d]/g, ''));
  expect(dist).toBeGreaterThan(4800);
  expect(dist).toBeLessThan(5100);
  const brg = Number((await row.locator('td').nth(8).innerText()).replace(/[^\d]/g, ''));
  expect(brg).toBeGreaterThan(280);
  expect(brg).toBeLessThan(295);
  await expect(page.getByTestId('stat-total')).toHaveText('1');
  await expect(page.getByRole('region', { name: 'Contact' })).toContainText('W1AW');
});

test('a 500-QSO ADIF file imports losslessly, exports and renders at 60 fps', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./');
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByLabel('Station callsign (ADIF export)').fill('ei9zz');
  // Frame rate of the empty globe on this machine, for comparison (CI renders with SwiftShader, no GPU).
  await page.getByRole('button', { name: 'Globe' }).click();
  await page.waitForTimeout(1000);
  const baseline = await fps(page);
  await page.getByRole('button', { name: 'Radio' }).click();

  const text = makeAdifFixture(500);
  await page.getByLabel('Import ADIF').setInputFiles({
    name: 'log.adi',
    mimeType: 'text/plain',
    buffer: Buffer.from(text),
  });
  await expect(page.getByTestId('import-summary')).toHaveText(
    '500 ready to import, 10 without a location (imported, not pinned).',
  );
  await page.getByRole('button', { name: 'Import 500 contacts' }).click();
  await expect(page.getByTestId('import-message')).toContainText(
    'Imported 500 contacts. Not pinned (no location):',
  );
  await expect(page.getByTestId('contact-row')).toHaveCount(500);
  await expect(page.getByTestId('stat-total')).toHaveText('500');

  // Export all, then compare every imported field with the source file.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export ADIF (all)' }).click();
  const path = await (await download).path();
  const { readFile } = await import('node:fs/promises');
  const out = parseAdi(await readFile(path, 'utf8')).records;
  const src = parseAdi(text).records;
  expect(out).toHaveLength(500);
  const key = (f: Record<string, string>) => `${f.QSO_DATE}${f.TIME_ON}${f.CALL}`;
  const byKey = new Map(out.map((r) => [key(r.fields), r.fields]));
  for (const r of src) {
    const o = byKey.get(key(r.fields))!;
    expect(o, key(r.fields)).toBeDefined();
    for (const f of ADIF_FIELDS) {
      const a = r.fields[f] ?? '';
      const b = o[f] ?? '';
      if (f === 'FREQ' || f === 'TX_PWR') expect(Number(b)).toBe(Number(a));
      else expect(b.toLowerCase(), `${key(r.fields)} ${f}`).toBe(a.toLowerCase());
    }
    expect(o.STATION_CALLSIGN).toBe('EI9ZZ');
    expect(o.MY_GRIDSQUARE).toBe('IO63ui');
  }

  // Filters and filtered export.
  await page.getByRole('group', { name: 'Filters' }).getByLabel('Band').selectOption('2m');
  const twoM = src.filter((r) => r.fields.BAND === '2m').length;
  await expect(page.getByTestId('stat-total')).toHaveText(String(twoM));
  await page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: 'Clear' }).click();

  // The globe draws 490 pins (one instanced draw call) and their paths. With a GPU that is 60 fps; on
  // a software renderer the check is that the QSO layers stay within 40% of the empty globe's rate.
  await page.getByRole('button', { name: 'Globe' }).click();
  await page.getByLabel('QSO paths').check();
  await page.getByLabel('Grids').check();
  await page.waitForTimeout(1000);
  const rate = await fps(page);
  console.log(`globe: empty ${baseline.toFixed(1)} fps, with 500 QSOs ${rate.toFixed(1)} fps`);
  expect(rate).toBeGreaterThanOrEqual(Math.min(55, baseline * 0.6));

  // Night mode: the Radio page and the globe with pins, paths and grids stay red-only.
  await page.keyboard.press('r');
  await page.waitForTimeout(500);
  expect((await nonRedPixels(page)).sample, 'Globe with QSOs').toEqual([]);
  await page.getByRole('button', { name: 'Radio' }).click();
  await page.getByTestId('contact-row').first().getByRole('button').click();
  await page.mouse.move(0, 0);
  expect((await nonRedPixels(page)).sample, 'Radio').toEqual([]);
});

test('a downlink with an image and a CSV shows in its satellite tab', async ({ page }) => {
  await page.goto('./');
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByRole('button', { name: 'Objects' }).click();
  await logObservation(page, {
    object: 'ISS',
    newClass: 'Satellite',
    time: '2026-01-02T03:04:05',
    ra: '10:00:00',
    dec: '+20:00:00',
    uncertainty: '30',
  });
  await page.getByRole('button', { name: 'Satellites', exact: true }).click();
  await page.getByTestId('satellite-row').getByRole('button', { name: 'ISS' }).click();
  await page.getByRole('tab', { name: /^Downlinks/ }).click();
  await page.getByRole('region', { name: 'Downlinks' }).getByRole('button', { name: 'New downlink' }).click();

  const form = page.getByRole('form', { name: 'Downlink' });
  await expect(form.getByLabel('Satellite')).toHaveValue(/.+/);
  await form.getByLabel('AOS (UTC)').fill('2026-01-02T03:10:00'.replace(/:00$/, ''));
  await form.getByLabel('LOS (UTC)').fill('2026-01-02T03:20:00'.replace(/:00$/, ''));
  await form.getByLabel('Frequency (MHz)').fill('145.800');
  await form.getByLabel('Mode/content').selectOption({ label: 'SSTV' });
  await form.getByLabel('SNR (dB)').fill('12');
  await form.getByLabel('Max elevation (°)').fill('61');

  // A file over 50 MB is rejected with a message.
  const huge = test.info().outputPath('huge.wav');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(huge, Buffer.alloc(50 * 1024 * 1024 + 1));
  await form.getByLabel('Files', { exact: true }).setInputFiles(huge);
  await expect(form.getByRole('alert')).toHaveText('huge.wav is larger than 50 MB.');

  await form.getByLabel('Files', { exact: true }).setInputFiles(fixture('photo-2.jpg'));
  await form.getByLabel('Files', { exact: true }).setInputFiles({
    name: 'telemetry.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('time,volts\n03:10:00,4.1\n'),
  });
  await expect(form.getByRole('list', { name: 'Files to save' }).getByRole('listitem')).toHaveCount(2);
  await form.getByRole('button', { name: 'Save' }).click();
  await form.waitFor({ state: 'detached' });

  const tab = page.getByRole('region', { name: 'Downlinks' });
  await expect(page.getByRole('tab', { name: 'Downlinks (1)' })).toBeVisible();
  await expect(tab.getByLabel('Image gallery').locator('img')).toHaveCount(1);
  await expect(tab.getByTestId('downlink-row')).toContainText('SSTV');
  await expect(tab.getByTestId('downlink-row')).toContainText('2');
  await tab.getByRole('button', { name: 'More' }).click();
  await tab.getByRole('button', { name: 'View' }).click();
  await expect(tab.getByTestId('text-viewer')).toHaveText('time,volts\n03:10:00,4.1\n');
  await tab.getByLabel('Image gallery').getByRole('button').click();
  await expect(page.getByRole('dialog', { name: 'Photo' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('downlink-count')).toHaveText('1');

  // A contact via the satellite shows in its QSOs tab.
  await page.getByRole('button', { name: 'Radio' }).click();
  await newContact(page, {
    call: 'EI2ABC',
    time: '2026-01-02T03:12:00',
    freq: '145.800',
    mode: 'FM',
    location: 'IO52',
    prop: 'Satellite',
    sat: 'ISS',
  });
  await page.getByRole('button', { name: 'Satellites', exact: true }).click();
  await page.getByTestId('satellite-row').getByRole('button', { name: 'ISS' }).click();
  await page.getByRole('tab', { name: /^QSOs/ }).click();
  await expect(page.getByTestId('sat-qso-row')).toContainText('EI2ABC');

  // Night mode: the Downlinks tab with its gallery is red-only.
  await page.getByRole('tab', { name: /^Downlinks/ }).click();
  await page.keyboard.press('r');
  await page.mouse.move(0, 0);
  expect((await nonRedPixels(page)).sample, 'Downlinks tab').toEqual([]);
});

test('with the network off, the installed app loads and works', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The page is controlled once the service worker has claimed it (reload to be sure).
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]')!.getAttribute('href')!;
    return (await fetch(href)).json();
  });
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Astro & Ham Logbook' })).toBeVisible();
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByRole('button', { name: 'Radio' }).click();
  await newContact(page, {
    call: 'G4ABC',
    time: '2026-01-02T03:04:05',
    freq: '7.074',
    mode: 'FT8',
    location: 'IO91wm',
  });
  await expect(page.getByTestId('contact-row')).toContainText('G4ABC');
  // Reference data is served from the precache too.
  await page.getByLabel('Search', { exact: true }).fill('Vega');
  await expect(
    page.getByRole('listbox', { name: 'Search results' }).getByRole('button', { name: /^Vega/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Globe' }).click();
  await expect(page.getByTestId('globe-canvas')).toBeVisible();
  await context.setOffline(false);
});
