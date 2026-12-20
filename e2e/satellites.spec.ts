import { expect, test, type Page } from '@playwright/test';
import { addSite, logObservation, nonRedPixels } from './helpers';
import { cross, norm, scale } from '../src/lib/orbit';
import { parseTle, tleStateJ2000 } from '../src/lib/tle';
import type { Vec3 } from '../src/lib/frames';
import { ISS_OEM_STATE, ISS_TLE, ISS_TLE_EARLIER } from '../tests/fixtures/iss';

/** Paste text into a field the way a clipboard paste does. */
async function paste(page: Page, label: string, text: string) {
  await page.getByLabel(label, { exact: true }).dispatchEvent('focus');
  await page.getByLabel(label, { exact: true }).evaluate((el, t) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

async function addTle(page: Page, text: string) {
  await page.getByRole('tab', { name: /^Reference/ }).click();
  const panel = page.getByRole('region', { name: 'Reference' });
  await panel.getByLabel('TLE', { exact: true }).fill(text);
  await panel.getByRole('button', { name: 'Add TLE' }).click();
  await expect(panel.getByLabel('TLE', { exact: true })).toHaveValue('');
}

async function addSolution(page: Page, epoch: string, six: number[]) {
  await page.getByRole('tab', { name: /^Orbits/ }).click();
  await page
    .getByRole('region', { name: 'Orbits' })
    .getByRole('button', { name: 'New orbit solution' })
    .click();
  const form = page.getByRole('form', { name: 'Orbit solution' });
  // Chrome drops zero milliseconds and zero seconds from datetime-local values.
  await form.getByLabel('Epoch (UTC)').fill(epoch.replace(/\.000$/, '').replace(/:00$/, ''));
  await paste(page, 'r x (km)', six.map((n) => n.toFixed(9)).join(' '));
  await expect(form.getByLabel('v z (km/s)')).not.toHaveValue('');
  await form.getByLabel('Method', { exact: true }).selectOption({ label: 'Gauss' });
  await form.getByRole('button', { name: 'Save' }).click();
  await form.waitFor({ state: 'detached' });
}

const km = async (page: Page, id: string) =>
  Number(
    (await page.getByRole('dialog', { name: 'Orbit result' }).getByTestId(id).innerText())
      .replace(/[^\d.+−-]/g, '')
      .replace('−', '-'),
  );

async function setupIss(page: Page) {
  await page.goto('./');
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByRole('button', { name: 'Objects' }).click();
  await logObservation(page, {
    object: 'ISS',
    newClass: 'Satellite',
    time: '2022-02-02T16:20:05',
    ra: '10:00:00',
    dec: '+20:00:00',
    uncertainty: '30',
  });
  await page.getByRole('button', { name: 'Satellites', exact: true }).click();
  await page.getByTestId('satellite-row').getByRole('button', { name: 'ISS' }).click();
}

test('an ISS vector from a known ephemeris is within 5 km of a contemporaneous TLE', async ({ page }) => {
  await setupIss(page);
  await addTle(page, ISS_TLE);
  await expect(page.getByTestId('reference-name')).toHaveText('NORAD 25544');
  await expect(page.getByTestId('tle-row')).toHaveCount(1);

  await addSolution(page, '2022-02-02T16:32:00.000', [...ISS_OEM_STATE.r, ...ISS_OEM_STATE.v]);
  const card = page.getByRole('dialog', { name: 'Orbit result' });
  await expect(card).toBeVisible();
  await expect(card.getByTestId('el-i')).toContainText('51.50');
  const dr = await km(page, 'cmp-dr');
  expect(dr).toBeGreaterThan(0);
  expect(dr).toBeLessThan(5);
  await expect(page.getByTestId('tle-gap-warning')).toHaveCount(0);

  // The scene clock is at the epoch; the Satellites page and the skill dashboard show the capture.
  await expect(page.getByTestId('scene-time')).toContainText('2022-02-02 16:32');
  await expect(page.getByTestId('satellite-row')).toContainText(`${dr.toFixed(3)} km`);
  await page.getByRole('button', { name: 'Skill' }).click();
  await expect(page.getByTestId('satellite-chart')).toBeVisible();

  // The globe draws the orbit, labelled with its epoch, and the Δt readout.
  await page.getByRole('button', { name: 'Globe' }).click();
  await expect(page.getByTestId('orbit-label')).toContainText('ISS valid at 2022-02-02 16:32:00.000 UTC');
  await expect(page.getByTestId('dt-from-epoch')).toContainText('Δt from epoch');
});

test('perturbed vectors give the expected RIC split', async ({ page }) => {
  await setupIss(page);
  await addTle(page, ISS_TLE);
  const epoch = '2022-02-02T16:40:00.000';
  const t = parseTle(ISS_TLE);
  const ref = tleStateJ2000(t.line1, t.line2, new Date(`${epoch}Z`))!;
  const R = scale(ref.r, 1 / norm(ref.r));
  const C = scale(cross(ref.r, ref.v), 1 / norm(cross(ref.r, ref.v)));
  const I = cross(C, R);
  const off = { radial: 2, inTrack: -3, crossTrack: 0.5 };
  const r: Vec3 = [0, 1, 2].map(
    (k) => ref.r[k] + R[k] * off.radial + I[k] * off.inTrack + C[k] * off.crossTrack,
  ) as Vec3;
  await addSolution(page, epoch, [...r, ...ref.v]);
  expect(await km(page, 'cmp-radial')).toBeCloseTo(2, 2);
  expect(await km(page, 'cmp-intrack')).toBeCloseTo(-3, 2);
  expect(await km(page, 'cmp-crosstrack')).toBeCloseTo(0.5, 2);
  expect(await km(page, 'cmp-dr')).toBeCloseTo(Math.hypot(2, 3, 0.5), 2);
  expect(await km(page, 'cmp-dv')).toBeLessThan(0.01);
});

test('evolution charts show TLE lines; status, archive and night mode', async ({ page }) => {
  await setupIss(page);
  await addTle(page, ISS_TLE);
  await addTle(page, ISS_TLE_EARLIER);
  await expect(page.getByTestId('tle-row')).toHaveCount(2);

  // A TLE for another satellite is refused.
  await page
    .getByLabel('TLE', { exact: true })
    .fill(
      '1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753\n2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667',
    );
  await page.getByRole('button', { name: 'Add TLE' }).click();
  await expect(page.getByRole('alert')).toContainText('NORAD 5');

  // Two solutions: the ephemeris vector, and the earlier TLE's own state at its epoch.
  await addSolution(page, '2022-02-02T16:32:00.000', [...ISS_OEM_STATE.r, ...ISS_OEM_STATE.v]);
  await page.getByRole('dialog', { name: 'Orbit result' }).getByRole('button', { name: 'Close' }).click();
  const early = parseTle(ISS_TLE_EARLIER);
  const s = tleStateJ2000(early.line1, early.line2, new Date('2022-02-02T03:00:00.000Z'))!;
  await addSolution(page, '2022-02-02T03:00:00.000', [...s.r, ...s.v]);
  await page.getByRole('dialog', { name: 'Orbit result' }).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('orbit-row')).toHaveCount(2);

  await page.getByRole('tab', { name: 'Evolution' }).click();
  for (const k of ['perigeeAlt', 'apogeeAlt', 'i', 'raan']) {
    const chart = page.getByTestId(`evolution-${k}`);
    await expect(chart.locator('.recharts-line-curve'), `${k} TLE line`).toHaveCount(1);
    await expect(chart.locator('.recharts-scatter-symbol'), `${k} solutions`).toHaveCount(2);
  }
  await expect(page.getByTestId('evo-elapsed')).toContainText('13h 32m 00s');
  await expect(page.getByTestId('evo-meanaltitudechange')).toContainText('km/day');

  // Snap to the earlier solution with the epoch slider.
  await page.getByLabel('Epoch slider').fill('0');
  await expect(page.getByTestId('evolution-epoch')).toHaveText('2022-02-02 03:00:00.000 UTC');
  await expect(page.getByTestId('scene-time')).toContainText('2022-02-02 03:00:00');

  // Status: decayed satellites keep their data and are listed with the status.
  await page.getByRole('button', { name: 'Set status' }).click();
  await page
    .getByRole('group', { name: 'Status' })
    .getByLabel('Status', { exact: true })
    .selectOption('lost');
  await page.getByLabel('Status note').fill('No signal');
  await page.getByRole('button', { name: 'Save status' }).click();
  await expect(page.getByTestId('sat-status')).toContainText('Lost');
  await expect(page.getByTestId('satellite-row')).toContainText('Lost');
  await expect(page.getByTestId('satellite-row')).toContainText('2');

  // Night mode: the Satellites page with the evolution charts, and the globe with orbits.
  await page.getByRole('button', { name: 'Set status' }).click();
  await page
    .getByRole('group', { name: 'Status' })
    .getByLabel('Status', { exact: true })
    .selectOption('active');
  await page.getByRole('button', { name: 'Save status' }).click();
  await page.keyboard.press('r');
  await expect(page.locator('html')).toHaveClass(/night/);
  await page.mouse.move(0, 0);
  const sats = await nonRedPixels(page);
  expect(sats.sample, 'Satellites').toEqual([]);

  await page.getByRole('button', { name: 'Globe' }).click();
  await page.getByRole('tab', { name: 'Evolution' }).click();
  await expect(page.getByTestId('orbit-label')).toHaveCount(1);
  await page.waitForTimeout(800);
  await page.mouse.move(0, 0);
  const globe = await nonRedPixels(page);
  expect(globe.sample, 'Globe with orbits').toEqual([]);

  // Archive layer: every captured orbit, each labelled.
  await page.getByRole('tab', { name: /^Orbits/ }).click();
  await page.getByRole('checkbox', { name: 'Archive' }).check();
  await expect(page.getByTestId('orbit-label')).toHaveCount(2);
  await page.getByRole('checkbox', { name: 'Archive' }).uncheck();
  await expect(page.getByTestId('orbit-label')).toHaveCount(1);
});
