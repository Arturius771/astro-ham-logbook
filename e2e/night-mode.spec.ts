import { expect, test } from '@playwright/test';
import { nonRedPixels } from './helpers';

test.describe('night mode', () => {
  test('every main view is red-only', async ({ page }) => {
    await page.goto('./');
    // Add a site so the site marker and the Settings table are on screen too.
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Add site' }).click();
    const form = page.getByRole('form', { name: 'Site' });
    await form.getByLabel('Name').fill('Home');
    await form.getByLabel('Latitude').fill('53.35');
    await form.getByLabel('Longitude').fill('-6.29');
    await form.getByLabel('Default').check();
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('cell', { name: 'IO63ui' })).toBeVisible();

    await page.keyboard.press('r');
    await expect(page.locator('html')).toHaveClass(/night/);
    await page.getByRole('button', { name: 'Add site' }).click(); // form open: inputs, buttons, checkbox
    await page.getByRole('button', { name: 'Add site' }).waitFor({ state: 'detached' });
    await page.mouse.move(0, 0);

    const settings = await nonRedPixels(page);
    expect(settings.sample, 'Settings').toEqual([]);

    await page.getByRole('button', { name: 'Globe' }).click();
    await expect(page.getByTestId('lst')).toContainText('Home');
    await page.waitForTimeout(1000);
    const globe = await nonRedPixels(page);
    expect(globe.sample, 'Globe').toEqual([]);
  });

  test('mode and brightness persist with no flash on load', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Night' }).click();
    await page.getByLabel('Brightness').fill('0.5');
    // The class must already be on <html> before any app script runs.
    await page.route('**/*.js', (route) => route.abort());
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/night/);
    await expect(page.locator('html')).toHaveAttribute('style', /--night-brightness: 0.5/);
  });
});
