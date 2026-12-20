import { expect, test } from '@playwright/test';
import { addSite, logObservation } from './helpers';

test('a backup round-trips into an empty browser', async ({ page, browser }, testInfo) => {
  await page.goto('./');
  await addSite(page, 'Home', '53.35', '-6.29');
  await page.getByRole('button', { name: 'Objects' }).click();
  await logObservation(page, {
    object: 'Target D',
    newClass: 'Fixed',
    time: '2026-04-01T22:00:00',
    ra: '18:36:56',
    dec: '+38:47:01',
    uncertainty: '20',
    photos: ['photo-1.png', 'photo-2.jpg'],
  });
  await logObservation(page, {
    object: 'Mars',
    newClass: 'Moving',
    time: '2026-04-02T22:00:00',
    ra: '06:00:00',
    dec: '+24:00:00',
  });
  await expect(page.getByRole('button', { name: 'No backup yet' })).toBeVisible();

  await page.getByRole('button', { name: 'Settings' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^astro-ham-logbook-\d{4}-\d{2}-\d{2}\.zip$/);
  const file = testInfo.outputPath('backup.zip');
  await download.saveAs(file);
  await expect(page.getByRole('button', { name: 'No backup yet' })).toBeHidden();

  // A fresh browser context has empty storage.
  const ctx = await browser.newContext();
  const fresh = await ctx.newPage();
  await fresh.goto('./');
  await fresh.getByRole('button', { name: 'Objects' }).click();
  await expect(fresh.getByText('Nothing logged yet.')).toBeVisible();

  await fresh.getByRole('button', { name: 'Settings' }).click();
  await fresh.getByLabel('Backup file').setInputFiles(file);
  await fresh.getByLabel('Import mode').selectOption('replace');
  await fresh.getByRole('button', { name: 'Import backup' }).click();
  await fresh.getByRole('button', { name: 'Confirm replace' }).click();
  await expect(fresh.getByRole('status')).toContainText('Imported');
  await expect(fresh.getByRole('cell', { name: 'IO63ui' })).toBeVisible();

  await fresh.getByRole('button', { name: 'Objects' }).click();
  await expect(fresh.getByRole('row', { name: /Target D/ })).toBeVisible();
  await expect(fresh.getByRole('row', { name: /Mars/ })).toBeVisible();
  await fresh.getByRole('button', { name: 'Target D' }).click();
  const panel = fresh.getByRole('region', { name: 'Object Target D' });
  await expect(panel.getByRole('region', { name: 'Gallery' }).locator('img')).toHaveCount(2);
  await expect(panel.getByTestId('estimate')).toContainText('18:36:56.0');
  await panel.getByRole('button', { name: 'More' }).click();
  await expect(panel).toContainText('+38:47:01');

  // Merging the same backup again changes nothing.
  await fresh.getByRole('button', { name: 'Settings' }).click();
  await fresh.getByLabel('Backup file').setInputFiles(file);
  await fresh.getByRole('button', { name: 'Import backup' }).click();
  await expect(fresh.getByRole('status')).toContainText('Imported 0 records (merge)');
  await ctx.close();
});
