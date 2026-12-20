import { expect, test, type Page } from '@playwright/test';
import { addSite, logObservation } from './helpers';

// Vega, J2000: 18h36m56.3s +38°47′01″. Any of these strings in the page would leak the answer.
const VEGA_COORDS = [/18:36:5\d/, /\+38:4[67]/, /279\.23/, /38\.78/];

async function expectNoVegaCoords(page: Page) {
  const html = await page.content();
  for (const re of VEGA_COORDS) expect(html, `page contains ${re}`).not.toMatch(re);
}

/** Search the header for a reference entry and start a new observation of it. */
async function startFromSearch(page: Page, query: string, result: RegExp) {
  await page.getByLabel('Search', { exact: true }).fill(query);
  const hit = page.getByRole('listbox', { name: 'Search results' }).getByRole('button', { name: result });
  await expect(hit).toBeVisible();
  await hit.click();
}

async function fillAndSave(page: Page, time: string, ra: string, dec: string, uncertainty: string) {
  const form = page.getByRole('form', { name: 'Observation' });
  await form.getByLabel('Time (UTC)').fill(time.replace(/:00$/, '')); // Chrome drops zero seconds
  await form.getByLabel('RA', { exact: true }).fill(ra);
  await form.getByLabel('Dec', { exact: true }).fill(dec);
  await form.getByLabel('Method', { exact: true }).selectOption({ label: 'Star-hop & chart' });
  await form.getByLabel('Uncertainty').fill(uncertainty);
  await form.getByRole('button', { name: 'Save' }).click();
  await form.waitFor({ state: 'detached' });
}

test('no reference coordinates in the DOM before the first observation', async ({ page }) => {
  await page.goto('./');
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByRole('button', { name: 'Objects' }).click();

  // Search shows names and IDs only.
  await page.getByLabel('Search', { exact: true }).fill('vega');
  await expect(page.getByRole('listbox', { name: 'Search results' })).toContainText('Vega · HIP 91262');
  await expectNoVegaCoords(page);

  // The form shows the link by name only.
  await page.getByRole('listbox', { name: 'Search results' }).getByRole('button', { name: /^Vega/ }).click();
  await expect(page.getByTestId('new-object-ref')).toContainText('Vega');
  await expectNoVegaCoords(page);

  // Link suggestions after another object's first save show names only.
  await page.getByRole('button', { name: 'Cancel' }).click();
  await logObservation(page, {
    object: 'Lyra star',
    newClass: 'Fixed',
    time: '2026-06-01T22:00:00',
    ra: '18:00:00',
    dec: '+30:00:00',
    uncertainty: '60',
  });
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.getByRole('button', { name: 'Delete observation' }).waitFor({ state: 'detached' });
  await expectNoVegaCoords(page);

  // After the first save, the Reveal card and the reference position appear.
  await startFromSearch(page, 'HIP 91262', /^Vega/);
  await fillAndSave(page, '2026-06-01T22:10:00', '18:37:30', '+38:40:00', '20');
  await expect(page.getByRole('dialog', { name: 'Reveal' })).toBeVisible();
  await expect(page.getByTestId('reference-coords')).toContainText(/18:36:5\d/);
});

test('a linked star’s Reveal card error matches the connector label and the dashboard', async ({ page }) => {
  await page.goto('./');
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByRole('button', { name: 'Objects' }).click();

  await startFromSearch(page, 'Vega', /^Vega/);
  await fillAndSave(page, '2026-06-01T22:10:00', '18:37:30', '+38:40:00', '20');

  const card = page.getByRole('dialog', { name: 'Reveal' });
  await expect(card).toContainText('Vega vs Vega · HIP 91262');
  const sep = (await page.getByTestId('reveal-separation').textContent())!.trim();
  expect(sep).toMatch(/^\d+\.\d\d′$/);
  await expect(card).toContainText('Within stated uncertainty');
  await expect(page.getByTestId('estimate-error')).toContainText(sep);
  await expect(page.getByTestId('history-error')).toHaveText(sep);
  await expect(page.getByTestId('convergence-chart')).toBeVisible();

  // Objects list: linked reference and estimate error.
  const row = page.getByRole('row', { name: /^Vega/ });
  await expect(row).toContainText('Vega · HIP 91262');
  await expect(row).toContainText(sep);

  // Globe: the connector from the estimate to the reference carries the same separation.
  await page.getByRole('button', { name: 'Globe' }).click();
  await expect(page.getByTestId('connector-label')).toHaveText(sep);

  // Skill dashboard: the observation counts, with the same error.
  await page.getByRole('button', { name: 'Skill' }).click();
  const method = page.getByTestId('method-row');
  await expect(method).toHaveCount(1);
  await expect(method).toContainText('Star-hop & chart');
  await expect(method.locator('td').nth(1)).toHaveText('1');
  await expect(method.locator('td').nth(2)).toHaveText(sep);
  await expect(page.getByTestId('error-chart')).toBeVisible();
  await expect(page.getByTestId('calibration')).toContainText('of 1 within');
});

test('Planning mode: band, note, flagged entries excluded from skill, kept on reload', async ({ page }) => {
  await page.goto('./');
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByRole('button', { name: 'Objects' }).click();

  await page.keyboard.press('p');
  await expect(page.getByRole('status')).toContainText('Planning mode — reference data visible');
  await expect(page.getByTestId('planning-note')).toBeVisible();

  // In Planning mode search shows coordinates.
  await page.getByLabel('Search', { exact: true }).fill('Vega');
  await expect(page.getByRole('listbox', { name: 'Search results' })).toContainText(/18:36:5\d/);
  await page.getByRole('listbox', { name: 'Search results' }).getByRole('button', { name: /^Vega/ }).click();
  await fillAndSave(page, '2026-06-01T22:10:00', '18:37:30', '+38:40:00', '20');
  await expect(page.getByRole('dialog', { name: 'Reveal' })).toContainText(
    'Not counted in skill stats (Planning mode)',
  );

  await page.getByRole('button', { name: 'Skill' }).click();
  await expect(page.getByText('No counted observations yet.')).toBeVisible();

  // Same local day: Planning mode is kept; the first-time note is not shown again.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Planning' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Planning' }).click();
  await expect(page.getByRole('status')).toBeVisible();
  await expect(page.getByTestId('planning-note')).toHaveCount(0);

  // A new local day opens in Logging mode.
  await page.evaluate(() => localStorage.setItem('ahl:planning', '2000-01-01'));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Planning' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('an unlinked Fixed object is offered nearby references after its first save', async ({ page }) => {
  await page.goto('./');
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByRole('button', { name: 'Objects' }).click();
  await logObservation(page, {
    object: 'Bright one',
    newClass: 'Fixed',
    time: '2026-06-01T22:00:00',
    ra: '18:37:00',
    dec: '+38:50:00',
    uncertainty: '30',
  });
  const offer = page.getByRole('dialog', { name: 'Link suggestions' });
  await expect(offer).toBeVisible();
  const options = offer.getByRole('listitem');
  expect(await options.count()).toBeLessThanOrEqual(3);
  await offer.getByRole('button', { name: /^Vega/ }).click();
  await expect(page.getByRole('dialog', { name: 'Reveal' })).toContainText('Bright one vs Vega');
  await expect(page.getByTestId('reference-name')).toHaveText(/^Vega/);

  // A second observation does not offer links again; editing after the reveal is flagged.
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const form = page.getByRole('form', { name: 'Observation' });
  await form.getByLabel('RA', { exact: true }).fill('18:36:57');
  await form.getByRole('button', { name: 'Save' }).click();
  await form.waitFor({ state: 'detached' });
  await expect(page.getByRole('dialog', { name: 'Reveal' })).toContainText(
    'Not counted in skill stats (edited after reveal)',
  );
});
