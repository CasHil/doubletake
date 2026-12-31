import { copyFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import type { StartApp } from '../../action/app/start.ts';
import { record } from '../../action/record.ts';
import { firstPageDemos, type FirstPageDemo } from '../../docs/first-page.ts';
import { dataUrl, saveFrame, saveLastFrame, withClip } from './pictures.ts';
import { ROOT } from './stamps.ts';

interface App {
  style: string;
  before: string;
  after: string;
  preview: number;
}

const DESKTOP = { width: 320, height: 200 };
const PREVIEW = { width: 640, height: 392 };
const FACE = (name: string, weight: string, file: string): string => `@font-face { font-family: "${name}"; font-weight: ${weight}; src: url(${dataUrl(join(ROOT, 'demo/app', file), 'font/woff2')}) }`;
const STYLE = `
${FACE('Parkinsans', '300 800', 'display.woff2')}
${FACE('Hanken Grotesk', '100 900', 'text.woff2')}
* { box-sizing: border-box }
body { margin: 0; height: 100vh; padding: 14px 16px; background: #fff; color: #17263f; font: 500 20px/1.3 "Hanken Grotesk"; transition: background .3s, color .3s }
header { display: flex; align-items: center; justify-content: space-between; height: 44px; margin-bottom: 10px }
h1 { margin: 0; font: 700 25px Parkinsans; letter-spacing: -.02em }
button { height: 44px; padding: 0 14px; border: 0; border-radius: 8px; background: #1d4f91; color: #fff; font: 600 17px Parkinsans }
ul { margin: 0; padding: 0; list-style: none }
li { display: flex; gap: 12px; align-items: center; height: 52px; border-top: 1px solid #8886 }`;

const TODO = '<ul><li><i></i>Buy bread<li><i></i>Call grandma</ul>';
const MAIL = (onDelete: string): string => `<header><h1>Mail</h1></header><ul><li id="mail">Lunch on Sunday? <button onclick="mail.hidden = true${onDelete}">Delete</button><li>Your book is ready</ul>`;
const LOGIN = (onSubmit: string): string => `<form onsubmit="event.preventDefault()${onSubmit}"><label for="password">Password</label><input id="password" type="password"><p id="error"></p><button>Log in</button></form>`;

const APPS: Record<FirstPageDemo['slug'], App> = {
  'dark-mode': {
    style: 'i { width: 22px; height: 22px; border: 2px solid; border-radius: 7px; opacity: .6 } .dark { background: #0c1526; color: #e6edf8 } .dark button { background: #e6edf8; color: #0c1526 }',
    before: `<header><h1>To do</h1></header>${TODO}`,
    after: `<header><h1>To do</h1><button onclick="this.textContent = document.body.classList.toggle('dark') ? 'Light mode' : 'Dark mode'">Dark mode</button></header>${TODO}`,
    preview: Number.MAX_SAFE_INTEGER,
  },
  undo: {
    style: '[hidden] { display: none !important } li button { margin-left: auto } #deleted { position: absolute; left: 10px; right: 10px; bottom: 10px; height: 56px; padding: 0 7px 0 14px; border-radius: 10px; background: #17263f; color: #fff; display: flex; align-items: center; justify-content: space-between } #deleted button { background: #fff; color: #17263f }',
    before: MAIL(''),
    after: `${MAIL('; deleted.hidden = false')}<div id="deleted" hidden>Mail deleted <button onclick="mail.hidden = false; deleted.hidden = true">Undo</button></div>`,
    preview: 3.5,
  },
  'log-in': {
    style: 'label { display: block; margin-bottom: 6px } input { width: 100%; height: 46px; padding: 0 14px; border: 2px solid #8a919b; border-radius: 8px; font: inherit } p { height: 26px; margin: 4px 0; color: #c62828; font-weight: 600 } .wrong input { border-color: #c62828 }',
    before: LOGIN(''),
    after: LOGIN("; this.className = 'wrong'; error.textContent = 'Wrong password'"),
    preview: Number.MAX_SAFE_INTEGER,
  },
};

const serve = (style: string, body: string): StartApp => async () => {
  const server = createServer((_, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Demo</title><link rel="icon" href="data:,"><style>${STYLE}${style}</style>${body}`);
  });
  await new Promise<void>((ready) => { server.listen(0, '127.0.0.1', ready); });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The demo has no port.');
  return { origin: `http://127.0.0.1:${address.port}`, stop: async () => { server.close(); } };
};

async function drawAfter([address, size]: readonly [string, typeof PREVIEW]): Promise<string> {
  const image = Object.assign(new Image(), { src: address });
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), size);
  canvas.getContext('2d')?.drawImage(image, size.width - image.naturalWidth, 0);
  return canvas.toDataURL('image/webp', 0.9).split(',')[1] ?? '';
}

async function savePreview(clip: string, preview: string, seconds: number): Promise<void> {
  await saveFrame(clip, preview, seconds);
  writeFileSync(preview, Buffer.from(await withClip(preview, (page, address) => page.evaluate(drawAfter, [address, PREVIEW] as const)), 'base64'));
}

const picture = (name: string): string => join(ROOT, `docs/images/${name}.webp`);

export async function filmFirstPage(folder: string): Promise<void> {
  await Promise.all(firstPageDemos.map(async ({ slug, criteria }) => {
    const { style, before, after, preview } = APPS[slug];
    const out = join(folder, slug);
    const results = await record({ body: criteria, sha: '3f9c2ab', baseSha: '8d41c07', preview: null, base: serve(style, before), pr: serve(style, after), setup: null, pages: [], out, desktop: DESKTOP });
    if (results.criteria[0]?.verdict !== 'pass') throw new Error(`"${slug}" should pass: ${JSON.stringify(results.criteria)}`);
    const clip = join(out, '1-side-by-side.webp');
    copyFileSync(clip, picture(slug));
    await saveLastFrame(clip, picture(`${slug}-still`));
    await savePreview(clip, picture(`${slug}-preview`), preview);
  }));
}
