import type { Page } from 'playwright';
import type { Slice } from '../film/place-scene.ts';
import { takePicture } from './screenshot.ts';

const SHARP_SLICE = 3000;
const MOST_WIDE = 4000;

export async function takeSharp(page: Page, sharpness: number): Promise<Slice[]> {
  const { width, height } = await page.evaluate((most) => ({ width: Math.min(most, Math.max(innerWidth, document.documentElement.scrollWidth)), height: document.documentElement.scrollHeight }), MOST_WIDE);
  const browser = await page.context().newCDPSession(page);
  const slices: Slice[] = [];
  for (let top = 0; top < height; top += SHARP_SLICE) {
    const tall = Math.min(SHARP_SLICE, height - top);
    const screenshot = async (): Promise<Buffer> => {
      const { data } = await browser.send('Page.captureScreenshot', { captureBeyondViewport: true, clip: { x: 0, y: top, width, height: tall, scale: sharpness } });
      return Buffer.from(data, 'base64');
    };
    slices.push({ top, height: tall, png: await takePicture({ screenshot }, {}) });
  }
  await browser.detach();
  return slices;
}
