import { setTimeout as pause } from 'node:timers/promises';
import type { Page, PageScreenshotOptions } from 'playwright';
import { messageOf } from './errors.ts';

const TRIES = 3;
const PAUSE = 200;

export async function takePicture(page: Pick<Page, 'screenshot'>, options: PageScreenshotOptions, tries = TRIES): Promise<Buffer> {
  try {
    return await page.screenshot(options);
  } catch (error) {
    if (tries <= 1 || !messageOf(error).includes('Unable to capture screenshot')) throw error;
    await pause(PAUSE);
    return takePicture(page, options, tries - 1);
  }
}
