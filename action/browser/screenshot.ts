import { setTimeout as pause } from 'node:timers/promises';
import type { Page, PageScreenshotOptions } from 'playwright';
import { messageOf } from '../errors.ts';
import { readPicture, toPng } from '../compare/pixels.ts';

const PAUSES = [200, 400, 800, 1600];
const TALLEST = 16_000;
const SLICE = 8000;

export async function untilNotRefused<T>(take: () => Promise<T>, [wait, ...later] = PAUSES): Promise<T> {
  try {
    return await take();
  } catch (error) {
    if (wait === undefined || !messageOf(error).includes('Unable to capture screenshot')) throw error;
    await pause(wait);
    return untilNotRefused(take, later);
  }
}

export const takePicture = (page: Pick<Page, 'screenshot'>, options: PageScreenshotOptions): Promise<Buffer> => untilNotRefused(() => page.screenshot(options));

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
