import { expect, test } from '@playwright/test';

test('create, edit and delete a site; only one default', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Settings' }).click();

  const add = async (name: string, lat: string, lon: string, isDefault: boolean) => {
    await page.getByRole('button', { name: 'Add site' }).click();
    const form = page.getByRole('form', { name: 'Site' });
    await form.getByLabel('Name').fill(name);
    await form.getByLabel('Latitude').fill(lat);
    await form.getByLabel('Longitude').fill(lon);
    if (isDefault) await form.getByLabel('Default').check();
    await form.getByRole('button', { name: 'Save' }).click();
  };

  await add('Dublin', '53.35', '-6.29', true);
  await add('Bad', '95', '0', false);
  await expect(page.getByRole('alert')).toHaveText('Latitude must be −90 to 90.');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await add('Sydney', '-33.87', '151.21', true);

  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Dublin' })).toContainText('IO63ui');
  await expect(rows.filter({ hasText: 'Dublin' })).not.toContainText('Default');
  await expect(rows.filter({ hasText: 'Sydney' })).toContainText('Default');

  await rows.filter({ hasText: 'Dublin' }).getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('form', { name: 'Site' }).getByLabel('Name').fill('Dublin North');
  await page.getByRole('form', { name: 'Site' }).getByRole('button', { name: 'Save' }).click();
  await expect(rows.filter({ hasText: 'Dublin North' })).toHaveCount(1);

  await rows.filter({ hasText: 'Sydney' }).getByRole('button', { name: 'Delete' }).click();
  await rows.filter({ hasText: 'Sydney' }).getByRole('button', { name: 'Confirm delete' }).click();
  await expect(rows).toHaveCount(1);

  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
});

test('planning toggle and shortcuts', async ({ page }) => {
  await page.goto('./');
  const planning = page.getByRole('button', { name: 'Planning' });
  await expect(planning).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('p');
  await expect(planning).toHaveAttribute('aria-pressed', 'true');
  await planning.click();
  await expect(planning).toHaveAttribute('aria-pressed', 'false');
});
