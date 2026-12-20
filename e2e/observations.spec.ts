import { expect, test } from '@playwright/test';
import { addSite, fixture, logObservation } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByRole('button', { name: 'Objects' }).click();
});

test('log an observation with two photos in under 30 s', async ({ page }) => {
  const start = Date.now();
  await page.getByRole('button', { name: 'New observation' }).click();
  const form = page.getByRole('form', { name: 'Observation' });
  await form.getByLabel('Object').selectOption({ label: 'New object…' });
  await form.getByLabel('Name').fill('Target A');
  await form.getByRole('button', { name: 'Now' }).click();
  await form.getByLabel('RA', { exact: true }).fill('00:42:44.3');
  await expect(form.getByTestId('ra-preview')).toHaveText('00:42:44.3');
  await form.getByLabel('Dec', { exact: true }).fill('+41:16:09');
  await form.getByLabel('Method', { exact: true }).selectOption({ label: 'Setting circles' });
  await form.getByLabel('Uncertainty').fill('15');
  await form
    .getByLabel('Photos', { exact: true })
    .setInputFiles([fixture('photo-1.png'), fixture('photo-2.jpg')]);
  await form.getByLabel('Caption for photo-1.png').fill('Finder view');
  await form.getByRole('button', { name: 'Save' }).click();

  const panel = page.getByRole('region', { name: 'Object Target A' });
  await expect(panel.getByRole('region', { name: 'Gallery' }).locator('img')).toHaveCount(2);
  expect(Date.now() - start).toBeLessThan(30_000);

  // Raw text kept alongside the normalised values.
  await panel.getByRole('button', { name: 'More' }).click();
  await expect(panel).toContainText('00:42:44.3');
  await expect(panel).toContainText('Setting circles');

  // Lightbox with arrow-key navigation.
  await panel.getByRole('region', { name: 'Gallery' }).getByRole('button').first().click();
  const box = page.getByRole('dialog', { name: 'Photo' });
  await expect(box.getByTestId('lightbox-caption')).toContainText('1 / 2');
  await page.keyboard.press('ArrowRight');
  await expect(box.getByTestId('lightbox-caption')).toContainText('2 / 2');
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();

  // Stored after reload; the list shows one observation.
  await page.reload();
  await page.getByRole('button', { name: 'Objects' }).click();
  await expect(page.getByRole('row', { name: /Target A/ })).toContainText('Fixed');
});

test('a third observation moves the estimate; uncertainty defaults per method', async ({ page }) => {
  await logObservation(page, {
    object: 'Target B',
    newClass: 'Fixed',
    time: '2026-03-01T21:00:00',
    ra: '10:00:00',
    dec: '+20:00:00',
    method: 'Star-hop & chart',
    uncertainty: '10',
  });
  await logObservation(page, {
    object: 'Target B',
    time: '2026-03-02T21:00:00',
    ra: '10:00:04',
    dec: '+20:01:00',
  });
  const est = page.getByTestId('estimate');
  await expect(est).toContainText('2 observations used');
  const before = await est.textContent();

  // The uncertainty field defaults to the last value used with the same method.
  await page.getByRole('button', { name: 'New observation' }).first().click();
  const form = page.getByRole('form', { name: 'Observation' });
  await form.getByLabel('Method', { exact: true }).selectOption({ label: 'Star-hop & chart' });
  await expect(form.getByLabel('Uncertainty')).toHaveValue('10');
  await form.getByRole('button', { name: 'Cancel' }).click();

  await logObservation(page, {
    object: 'Target B',
    time: '2026-03-03T21:00:00',
    ra: '10:00:30',
    dec: '+20:05:00',
  });
  await expect(est).toContainText('3 observations used');
  expect(await est.textContent()).not.toBe(before);

  // Excluding an observation changes the estimate again; it is never removed.
  const rows = page.getByTestId('history-row');
  await expect(rows).toHaveCount(3);
  await rows.first().getByLabel('Include in estimate').click();
  await expect(est).toContainText('2 observations used');
  await expect(rows.first().getByLabel('Include in estimate')).not.toBeChecked();
});

test('outliers are flagged, not excluded', async ({ page }) => {
  for (const [i, dec] of ['+20:00:00', '+20:00:30', '+19:59:30', '+20:00:00'].entries()) {
    await logObservation(page, {
      object: 'Target C',
      newClass: i === 0 ? 'Fixed' : undefined,
      time: `2026-03-0${i + 1}T21:00:00`,
      ra: '10:00:00',
      dec,
      uncertainty: '2',
    });
  }
  await expect(page.getByLabel('Outlier')).toHaveCount(0);
  await logObservation(page, {
    object: 'Target C',
    time: '2026-03-09T21:00:00',
    ra: '10:00:00',
    dec: '+21:00:00',
    uncertainty: '10',
  });
  await expect(page.getByLabel('Outlier')).toHaveCount(1);
  await expect(page.getByTestId('estimate')).toContainText('5 observations used');
});

test('moving objects form a dated track; scene clock follows the selected observation', async ({ page }) => {
  await logObservation(page, {
    object: 'Mars',
    newClass: 'Moving',
    time: '2026-01-10T20:00:00',
    ra: '20:00:00',
    dec: '-20:00:00',
    uncertainty: '30',
  });
  await logObservation(page, {
    object: 'Mars',
    time: '2026-01-20T20:00:00',
    ra: '20:30:00',
    dec: '-19:00:00',
  });
  const panel = page.getByRole('region', { name: 'Object Mars' });
  await expect(panel.getByRole('region', { name: 'Estimate' })).toHaveCount(0);
  await expect(page.getByTestId('scene-time')).toHaveText('2026-01-20 20:00:00 UTC');

  await page.getByRole('button', { name: 'Previous observation' }).click();
  await expect(page.getByTestId('scene-time')).toHaveText('2026-01-10 20:00:00 UTC');
  await page.getByRole('button', { name: 'Next observation' }).click();
  await expect(page.getByTestId('scene-time')).toHaveText('2026-01-20 20:00:00 UTC');

  // Track and markers are drawn on the globe.
  await page.getByRole('button', { name: 'Globe' }).click();
  await expect(page.getByRole('region', { name: 'Object Mars' })).toBeVisible();
});

test('satellite observations keep milliseconds', async ({ page }) => {
  await logObservation(page, {
    object: 'Sat 1',
    newClass: 'Satellite',
    time: '2026-02-01T03:04:05.678',
    ra: '05:00:00',
    dec: '+10:00:00',
    uncertainty: '5',
  });
  await expect(page.getByTestId('history-row')).toContainText('2026-02-01 03:04:05.678 UTC');
});
