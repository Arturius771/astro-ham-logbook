import type { Page } from '@playwright/test';

/** Count pixels whose green or blue channel exceeds 10% of red, decoding the PNG in the browser. */
export async function nonRedPixels(page: Page): Promise<{ bad: number; total: number; sample: number[][] }> {
  const png = await page.screenshot();
  const checker = await page.context().newPage();
  try {
    return await checker.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d', { colorSpace: 'srgb' })!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let bad = 0;
      const sample: number[][] = [];
      for (let i = 0; i < d.length; i += 4) {
        const limit = 0.1 * d[i];
        if (d[i + 1] > limit || d[i + 2] > limit) {
          bad++;
          if (sample.length < 10)
            sample.push([(i / 4) % c.width, Math.floor(i / 4 / c.width), d[i], d[i + 1], d[i + 2]]);
        }
      }
      return { bad, total: d.length / 4, sample };
    }, png.toString('base64'));
  } finally {
    await checker.close();
  }
}

/** Pause the scene clock and set it to a UTC time ("YYYY-MM-DDTHH:MM:SS"). */
export async function setSceneTime(page: Page, utc: string): Promise<void> {
  const pause = page.getByRole('button', { name: 'Pause' });
  if (await pause.isVisible()) await pause.click();
  await page.getByLabel('Scene time (UTC)').fill(utc);
}

export const fixture = (name: string) => new URL(`./fixtures/${name}`, import.meta.url).pathname;

/** Add a site in Settings, then return to the previous view's state (Settings stays open). */
export async function addSite(
  page: Page,
  name: string,
  lat: string,
  lon: string,
  isDefault = true,
): Promise<void> {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Add site' }).click();
  const form = page.getByRole('form', { name: 'Site' });
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('Latitude').fill(lat);
  await form.getByLabel('Longitude').fill(lon);
  if (isDefault) await form.getByLabel('Default').check();
  await form.getByRole('button', { name: 'Save' }).click();
  await form.waitFor({ state: 'detached' });
}

export interface ObsInput {
  object: string;
  /** Create the object with this class when it doesn't exist yet. */
  newClass?: 'Fixed' | 'Moving' | 'Satellite' | 'Transient';
  time: string;
  ra: string;
  dec: string;
  method?: string;
  uncertainty?: string;
  photos?: string[];
  /** The form is already open with the object prefilled (from search). */
  prefilled?: boolean;
}

/** Open the observation form from the Objects view and save one observation. */
export async function logObservation(page: Page, o: ObsInput): Promise<void> {
  if (!o.prefilled) await page.getByRole('button', { name: 'New observation' }).first().click();
  const form = page.getByRole('form', { name: 'Observation' });
  if (o.prefilled) {
    // Object already chosen.
  } else if (o.newClass) {
    await form.getByLabel('Object').selectOption({ label: 'New object…' });
    await form.getByLabel('Name').fill(o.object);
    await form.getByLabel('Class').selectOption({ label: o.newClass });
  } else {
    await form.getByLabel('Object').selectOption({ label: o.object });
  }
  // Chrome drops zero seconds from datetime-local values.
  await form.getByLabel('Time (UTC)').fill(o.time.replace(/:00$/, ''));
  await form.getByLabel('RA', { exact: true }).fill(o.ra);
  await form.getByLabel('Dec', { exact: true }).fill(o.dec);
  await form.getByLabel('Method', { exact: true }).selectOption({ label: o.method ?? 'Star-hop & chart' });
  if (o.uncertainty !== undefined) await form.getByLabel('Uncertainty').fill(o.uncertainty);
  if (o.photos) await form.getByLabel('Photos', { exact: true }).setInputFiles(o.photos.map(fixture));
  await form.getByRole('button', { name: 'Save' }).click();
  await form.waitFor({ state: 'detached' });
}
