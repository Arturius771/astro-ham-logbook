import { expect, test } from '@playwright/test';
import { setSceneTime } from './helpers';

test('known time gives the correct GAST and LST on screen', async ({ page }) => {
  await page.goto('./');
  // Meeus Example 12.a: 1987-04-10 0h UT, apparent sidereal time 13h10m46.1351s.
  await setSceneTime(page, '1987-04-10T00:00');
  await expect(page.getByTestId('scene-time')).toHaveText('1987-04-10 00:00:00 UTC');
  await expect(page.getByTestId('gast')).toHaveText('GAST 13:10:46');
  await expect(page.getByTestId('lst')).toHaveText('LST: no default site');

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Add site' }).click();
  const form = page.getByRole('form', { name: 'Site' });
  await form.getByLabel('Name').fill('East 90');
  await form.getByLabel('Latitude').fill('0');
  await form.getByLabel('Longitude').fill('90');
  await form.getByLabel('Default').check();
  await form.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Globe' }).click();
  // LST = GAST + 6h
  await expect(page.getByTestId('lst')).toHaveText('LST 19:10:46 (East 90)');
});
