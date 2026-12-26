import { setTimeout as pause } from 'node:timers/promises';
import type { Page, PageScreenshotOptions } from 'playwright';
import { messageOf } from './errors.ts';

const PAUSES = [200, 400, 800, 1600];

export async function takePicture(page: Pick<Page, 'screenshot'>, options: PageScreenshotOptions, [wait, ...later] = PAUSES): Promise<Buffer> {
  try {
    return await page.screenshot(options);
  } catch (error) {
    if (wait === undefined || !messageOf(error).includes('Unable to capture screenshot')) throw error;
    await pause(wait);
    return takePicture(page, options, later);
  }
}
