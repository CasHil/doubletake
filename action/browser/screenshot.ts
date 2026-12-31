import { setTimeout as pause } from 'node:timers/promises';
import type { Page, PageScreenshotOptions } from 'playwright';
import { messageOf } from '../errors.ts';
import { readPicture, toPng } from '../compare/pixels.ts';

const PAUSES = [200, 400, 800, 1600];
const TALLEST = 16_000;
const SLICE = 8000;

export async function takePicture(page: Pick<Page, 'screenshot'>, options: PageScreenshotOptions, [wait, ...later] = PAUSES): Promise<Buffer> {
  try {
    return await page.screenshot(options);
  } catch (error) {
    if (wait === undefined || !messageOf(error).includes('Unable to capture screenshot')) throw error;
    await pause(wait);
    return takePicture(page, options, later);
  }
}

export async function takeWholePage(page: Pick<Page, 'screenshot'>): Promise<Buffer> {
  const options = { fullPage: true, animations: 'disabled' } as const;
  const whole = await takePicture(page, options);
  const { width, height } = await readPicture(whole);
  if (height <= TALLEST) return whole;
  const slices: Buffer[] = [];
  for (let y = 0; y < height; y += SLICE) {
    const slice = await readPicture(await takePicture(page, { ...options, clip: { x: 0, y, width, height: Math.min(SLICE, height - y) } }));
    slices.push(slice.pixels);
  }
  return toPng({ width, height, pixels: Buffer.concat(slices) });
}
