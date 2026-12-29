import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { marked } from 'marked';
import type { Locator } from 'playwright';
import { commentFor } from '../../action/publish/comment.ts';
import type { Results } from '../../format/results.ts';
import { dataUrl, INTER, saveLastFrame, withClip } from './pictures.ts';
import { ROOT } from './stamps.ts';

const run = promisify(execFile);
const SHARP = 2;
const GITHUB = fileURLToPath(import.meta.resolve('github-markdown-css/github-markdown.css'));
const STYLE = `
@font-face { font-family: Inter; font-weight: 100 900; src: url(${dataUrl(INTER, 'font/woff2')}) }
${readFileSync(GITHUB, 'utf8')}
body { margin: 0; background: transparent }
main.markdown-body { border: 1px solid var(--borderColor-default); border-radius: 6px; overflow: hidden; font-family: Inter; font-size: 14px }
header { background: var(--bgColor-muted); border-bottom: 1px solid var(--borderColor-default); padding: 0 16px; height: 35px; display: flex; align-items: center; gap: 4px; line-height: normal; color: var(--fgColor-muted) }
header b { color: var(--fgColor-default) }
header span { border: 1px solid var(--borderColor-default); border-radius: 2em; padding: 0 7px; font-size: 12px; line-height: 16px; margin-right: 4px }
article { padding: 16px }
article > :first-child { margin-top: 0 !important }
article table { display: table !important; width: 100% !important; margin: 0 !important }
article td img { width: 100%; display: block }`;

interface Playing {
  clip: string;
  comment: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

declare global {
  interface Window {
    saveFrame: (seconds: number, picture: string) => Promise<void>;
  }
}

async function playInside({ clip, comment, x, y, width, height }: Playing): Promise<void> {
  const background = await createImageBitmap(await (await fetch(comment)).blob());
  const decoder = new ImageDecoder({ data: await (await fetch(clip)).arrayBuffer(), type: 'image/webp' });
  await Promise.all([decoder.tracks.ready, decoder.completed]);
  const canvas = Object.assign(document.createElement('canvas'), { width: background.width, height: background.height });
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser has no canvas to draw on.');
  context.imageSmoothingQuality = 'high';
  for (let n = 0; n < (decoder.tracks.selectedTrack?.frameCount ?? 0); n++) {
    const { image } = await decoder.decode({ frameIndex: n });
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(background, 0, 0);
    context.drawImage(image, x, y, width, height);
    await window.saveFrame((image.duration ?? 0) / 1e6, canvas.toDataURL('image/png').split(',')[1] ?? '');
    image.close();
  }
}

async function placeOf(part: Locator): Promise<Omit<Playing, 'clip' | 'comment'>> {
  const box = await part.boundingBox();
  if (!box) throw new Error('The comment has no clip in it.');
  return { x: box.x * SHARP, y: box.y * SHARP, width: box.width * SHARP, height: box.height * SHARP };
}

async function play(scheme: 'light' | 'dark', { body, clip, folder }: Record<'body' | 'clip' | 'folder', string>): Promise<void> {
  const frames = join(folder, scheme);
  mkdirSync(frames);
  const list = ['ffconcat version 1.0'];
  await withClip(clip, async (page, address) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setContent(`<!doctype html><style>${STYLE}</style><main class="markdown-body"><header><b>github-actions</b><span>bot</span>commented</header><article>${body.replace(/src="[^"]*"/, `src="${address}"`)}</article></main>`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const comment = `data:image/png;base64,${(await page.locator('main').screenshot({ omitBackground: true })).toString('base64')}`;
    await page.exposeFunction('saveFrame', (seconds: number, picture: string) => {
      const file = join(frames, `${list.length}.png`);
      writeFileSync(file, Buffer.from(picture, 'base64'));
      list.push(`file '${file}'\nduration ${seconds}`);
    });
    await page.evaluate(playInside, { clip: address, comment, ...(await placeOf(page.locator('article img'))) });
  }, { viewport: { width: 762, height: 700 }, deviceScaleFactor: SHARP });
  writeFileSync(join(frames, 'list.txt'), [...list, `file '${join(frames, `${list.length - 1}.png`)}'`].join('\n'));
  const moving = join(ROOT, `docs/images/comment-${scheme}.webp`);
  await run('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(frames, 'list.txt'), '-fps_mode', 'vfr', '-c:v', 'libwebp_anim', '-quality', '88', '-compression_level', '4', '-pix_fmt', 'yuva420p', '-loop', '0', moving]);
  await saveLastFrame(moving, join(ROOT, `docs/images/comment-${scheme}-still.webp`));
}

export async function filmComment(results: Results, clip: string, folder: string): Promise<void> {
  const body = await marked.parse(commentFor(results, 'http://localhost'));
  await Promise.all([play('light', { body, clip, folder }), play('dark', { body, clip, folder })]);
}
