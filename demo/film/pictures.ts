import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrowserContextOptions, Page } from 'playwright';
import { withBrowser } from '../../action/browser/launch.ts';
import type { Shot } from '../../action/film/screencast.ts';
import { ROOT } from './stamps.ts';

const SECURE_PAGE = 'http://localhost/';
export const INTER = join(ROOT, 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2');

async function drawFrame([clip, seconds]: readonly [string, number]): Promise<string> {
  const data = await (await fetch(clip)).arrayBuffer();
  const decoder = new ImageDecoder({ data, type: 'image/webp' });
  await Promise.all([decoder.tracks.ready, decoder.completed]);
  const last = (decoder.tracks.selectedTrack?.frameCount ?? 1) - 1;
  let { image } = await decoder.decode({ frameIndex: 0 });
  for (let n = 1; n <= last && image.timestamp + (image.duration ?? 0) <= seconds * 1e6; n++) {
    image.close();
    ({ image } = await decoder.decode({ frameIndex: n }));
  }
  const canvas = Object.assign(document.createElement('canvas'), { width: image.displayWidth, height: image.displayHeight });
  canvas.getContext('2d')?.drawImage(image, 0, 0);
  return canvas.toDataURL('image/webp', 0.9).split(',')[1] ?? '';
}

export async function withClip<T>(clip: string, use: (page: Page, address: string) => Promise<T>, options: BrowserContextOptions = {}): Promise<T> {
  return withBrowser(async (browser) => {
    const page = await browser.newPage(options);
    await page.route(`${SECURE_PAGE}**`, (route) => route.fulfill(route.request().url().endsWith('.webp') ? { path: clip } : { body: '', contentType: 'text/html' }));
    await page.goto(SECURE_PAGE);
    return use(page, `${SECURE_PAGE}clip.webp`);
  });
}

export async function saveFrame(clip: string, still: string, seconds: number): Promise<void> {
  writeFileSync(still, Buffer.from(await withClip(clip, (page, address) => page.evaluate(drawFrame, [address, seconds] as const)), 'base64'));
}

declare global {
  interface Window {
    saveHalf: (side: number, seconds: number, picture: string) => Promise<void>;
  }
}

async function cutHalves([clip, bar]: readonly [string, number]): Promise<void> {
  const data = await (await fetch(clip)).arrayBuffer();
  const decoder = new ImageDecoder({ data, type: 'image/webp' });
  await Promise.all([decoder.tracks.ready, decoder.completed]);
  const frames = decoder.tracks.selectedTrack?.frameCount ?? 0;
  for (let n = 0; n < frames; n++) {
    const { image } = await decoder.decode({ frameIndex: n });
    const half = image.displayHeight / 2;
    const canvas = Object.assign(document.createElement('canvas'), { width: image.displayWidth, height: half - bar });
    for (const side of [0, 1]) {
      canvas.getContext('2d')?.drawImage(image, 0, -side * half);
      await window.saveHalf(side, image.timestamp / 1e6, canvas.toDataURL('image/png').split(',')[1] ?? '');
    }
    image.close();
  }
}

export async function pagesWithoutBar(clip: string, bar: number, folder: string): Promise<[before: Shot[], after: Shot[]]> {
  const sides: [Shot[], Shot[]] = [[], []];
  await withClip(clip, async (page, address) => {
    await page.exposeFunction('saveHalf', (side: 0 | 1, at: number, picture: string) => {
      const file = join(folder, `${side}-${sides[side].length}.png`);
      writeFileSync(file, Buffer.from(picture, 'base64'));
      sides[side].push({ file, at });
    });
    await page.evaluate(cutHalves, [address, bar] as const);
  });
  return sides;
}

export const dataUrl = (file: string, type: string): string => `data:${type};base64,${readFileSync(file).toString('base64')}`;

export const saveLastFrame = (clip: string, still: string): Promise<void> => saveFrame(clip, still, Number.MAX_SAFE_INTEGER);

export async function makeSocialPicture(clip: string, picture: string): Promise<void> {
  const half = (position: string): string => `<i style="background-image:url(${dataUrl(clip, 'image/webp')});background-position:${position}"></i>`;
  await withBrowser(async (browser) => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.setContent(`<!doctype html><style>
@font-face { font-family: Inter; font-weight: 100 900; src: url(${dataUrl(INTER, 'font/woff2')}) }
body { margin: 0; background: #fff; font-family: Inter; color: #1f2328 }
main { padding: 28px 142px }
div { display: flex; align-items: center; gap: 18px; font-size: 34px; font-weight: 600; height: 48px }
svg { width: 48px; height: 48px }
h1 { font-size: 40px; line-height: 48px; letter-spacing: -.03em; margin: 12px 0 16px }
section { display: grid; grid-template-columns: 1fr 1fr; gap: 28px }
i { aspect-ratio: 1040 / 1042; background-size: 100% 200%; border: 1px solid #d1d9e0; border-radius: 10px }
</style><main><div>${readFileSync(join(ROOT, 'docs/icon.svg'), 'utf8')}Doubletake</div><h1>See the before and after of every pull request</h1><section>${half('top')}${half('bottom')}</section></main>`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({ path: picture });
  });
}
