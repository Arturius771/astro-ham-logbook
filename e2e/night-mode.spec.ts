import { expect, test } from '@playwright/test';
import { logObservation, nonRedPixels } from './helpers';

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

    // Observations with photos, an estimate and a track, so markers, panels and photos are on screen.
    await page.getByRole('button', { name: 'Objects' }).click();
    const now = new Date();
    const at = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString().slice(0, 19);
    await logObservation(page, {
      object: 'Target N',
      newClass: 'Fixed',
      time: at(3),
      ra: `${String(Math.floor((now.getUTCHours() + 6) % 24)).padStart(2, '0')}:00:00`,
      dec: '+30:00:00',
      uncertainty: '60',
      photos: ['photo-1.png', 'photo-2.jpg'],
    });
    await logObservation(page, {
      object: 'Target N',
      time: at(2),
      ra: `${String(Math.floor((now.getUTCHours() + 6) % 24)).padStart(2, '0')}:20:00`,
      dec: '+31:00:00',
    });
    await logObservation(page, {
      object: 'Track N',
      newClass: 'Moving',
      time: at(1),
      ra: '03:00:00',
      dec: '+10:00:00',
      uncertainty: '60',
    });
    await logObservation(page, { object: 'Track N', time: at(0.5), ra: '06:00:00', dec: '+20:00:00' });
    // A linked star, so the Reveal card, overlay, convergence chart and skill dashboard have content.
    await page.getByLabel('Search', { exact: true }).fill('Vega');
    await page
      .getByRole('listbox', { name: 'Search results' })
      .getByRole('button', { name: /^Vega/ })
      .click();
    await logObservation(page, {
      object: 'Vega',
      time: at(0.2),
      ra: '18:37:30',
      dec: '+38:40:00',
      uncertainty: '20',
      prefilled: true,
    });
    await logObservation(page, { object: 'Vega', time: at(0.1), ra: '18:36:00', dec: '+38:50:00' });
    await page.getByRole('button', { name: 'Settings' }).click();

    await page.keyboard.press('r');
    await expect(page.locator('html')).toHaveClass(/night/);
    await page.getByRole('button', { name: 'Add site' }).click(); // form open: inputs, buttons, checkbox
    await page.getByRole('button', { name: 'Add site' }).waitFor({ state: 'detached' });
    await page.mouse.move(0, 0);

    const settings = await nonRedPixels(page);
    expect(settings.sample, 'Settings').toEqual([]);

    await page.getByRole('button', { name: 'Objects' }).click();
    await page.getByRole('button', { name: 'Target N' }).click();
    await page.getByRole('button', { name: 'More' }).first().click();
    await expect(page.getByRole('region', { name: 'Gallery' }).locator('img')).toHaveCount(2);
    await page.mouse.move(0, 0);
    const objects = await nonRedPixels(page);
    expect(objects.sample, 'Objects').toEqual([]);

    await page.getByRole('region', { name: 'Gallery' }).getByRole('button').first().click();
    await page.mouse.move(0, 0);
    const lightbox = await nonRedPixels(page);
    expect(lightbox.sample, 'Lightbox').toEqual([]);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'New observation' }).first().click();
    await page
      .getByRole('form', { name: 'Observation' })
      .getByLabel('Object')
      .selectOption({ label: 'New object…' });
    await page.mouse.move(0, 0);
    const obsForm = await nonRedPixels(page);
    expect(obsForm.sample, 'Observation form').toEqual([]);
    await page.getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('button', { name: 'Vega' }).click();
    await expect(page.getByTestId('convergence-chart')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Reveal' })).toBeVisible();
    await page.mouse.move(0, 0);
    const reveal = await nonRedPixels(page);
    expect(reveal.sample, 'Reveal card and convergence chart').toEqual([]);

    await page.getByRole('button', { name: 'Skill' }).click();
    await expect(page.getByTestId('error-chart')).toBeVisible();
    await page.mouse.move(0, 0);
    const skill = await nonRedPixels(page);
    expect(skill.sample, 'Skill').toEqual([]);

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'About' }).click();
    await page.mouse.move(0, 0);
    const about = await nonRedPixels(page);
    expect(about.sample, 'About').toEqual([]);

    await page.getByRole('button', { name: 'Globe' }).click();
    await expect(page.getByTestId('lst')).toContainText('Home');
    await expect(page.getByTestId('connector-label')).toHaveCount(1);
    await page.waitForTimeout(1000);
    const globe = await nonRedPixels(page);
    expect(globe.sample, 'Globe').toEqual([]);

    // Planning mode: band, note, full catalogue sky and bodies.
    await page.keyboard.press('p');
    await expect(page.getByTestId('planning-note')).toBeVisible();
    await expect(page.getByTestId('body-label')).toHaveCount(9);
    await page.waitForTimeout(1000);
    const planning = await nonRedPixels(page);
    expect(planning.sample, 'Globe in Planning mode').toEqual([]);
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
