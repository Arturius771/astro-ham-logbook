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
