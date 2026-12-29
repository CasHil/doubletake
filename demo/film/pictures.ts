import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withBrowser } from '../../action/browser/launch.ts';
import { ROOT } from './stamps.ts';

const SECURE_PAGE = 'http://localhost/';
const INTER = join(ROOT, 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2');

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

export async function saveFrame(clip: string, still: string, seconds: number): Promise<void> {
  await withBrowser(async (browser) => {
    const page = await browser.newPage();
    await page.route(`${SECURE_PAGE}**`, (route) => route.fulfill(route.request().url().endsWith('.webp') ? { path: clip } : { body: '', contentType: 'text/html' }));
    await page.goto(SECURE_PAGE);
    writeFileSync(still, Buffer.from(await page.evaluate(drawFrame, [`${SECURE_PAGE}clip.webp`, seconds] as const), 'base64'));
  });
}

const dataUrl = (file: string, type: string): string => `data:${type};base64,${readFileSync(file).toString('base64')}`;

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
