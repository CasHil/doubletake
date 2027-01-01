import fs from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { Browser, Page } from 'playwright';
import { takePicture } from '../browser/screenshot.ts';
import { CouldNotRun } from '../errors.ts';
import { encode, reelsOf } from './clip.ts';
import type { Changed, Side } from './marks.ts';
import { momentsOf, sceneOf, SIDES, type Look, type Mark, type Moment, type Place, type Scene, type Slice } from './place-scene.ts';
import { FPS, SHARPNESS, type Shot } from './screencast.ts';

const MOST_WIDTH = 640;
const LOOSE_FIT = 6;

const STYLE = `<style>
  body { margin: 0; background: #0d1117; }
  .pane { position: relative; overflow: hidden; }
  .page { position: absolute; inset: 0 auto auto 0; will-change: transform; }
  .page > * { position: absolute; }
  .before { --ink: 207 34 46; } .after { --ink: 31 136 61; }
  .words { border-radius: 4px; background: rgb(var(--ink) / .3); }
  .before .words::after { content: ''; position: absolute; inset: calc(50% - 1px) 0 auto; height: 2px; background: rgb(var(--ink)); }
  .ring { box-sizing: border-box; border: 3px solid rgb(var(--ink)); border-radius: 6px; }
  .part { position: absolute; right: 8px; bottom: 8px; padding: 2px 8px; border-radius: 99px; background: rgb(13 17 23 / .85); color: #fff; font: 600 14px/20px Inter, system-ui, sans-serif; }
</style>`;

const widthOf = ({ sharp }: Look): number => (sharp[0]?.png.readUInt32BE(16) ?? 0) / SHARPNESS;

const pictureHtml = (whole: number, { top, height, png }: Slice): string => `<img style="top:${top}px;width:${whole}px;height:${height}px" src="data:image/png;base64,${png.toString('base64')}">`;

function markHtml({ kind, left, top, right, bottom }: Mark): string {
  const out = kind === 'words' ? 2 : 0;
  return `<i class="mark ${kind}" style="left:${left - out}px;top:${top - out / 2}px;width:${right - left + 2 * out}px;height:${bottom - top + out}px"></i>`;
}

function sceneHtml({ width, height, marks, parts }: Scene, place: Place): string {
  const panes = SIDES.map((side) => {
    const [from, to] = [Math.min(...parts.map(({ tops }) => tops[side])), Math.max(...parts.map(({ tops }) => tops[side])) + height];
    const near = place[side].sharp.filter((slice) => slice.top < to && slice.top + slice.height > from);
    return `<div class="pane ${side}" style="width:${width}px;height:${height}px"><div class="page">${near.map((slice) => pictureHtml(widthOf(place[side]), slice)).join('')}${marks[side].map(markHtml).join('')}</div></div>`;
  });
  return `${panes.join('')}${parts.length > 1 ? '<b class="part"></b>' : ''}`;
}

function draw({ left, count, moment: { part, tops, drawn } }: { left: number; count: number; moment: Moment }): void {
  const number = document.querySelector('.part');
  if (number) number.textContent = `${part + 1} / ${count}`;
  for (const side of ['before', 'after'] as const) {
    const page = document.querySelector<HTMLElement>(`.${side} .page`);
    if (!page) continue;
    page.style.transform = `translate(${-left}px, ${-tops[side]}px)`;
    for (const [i, mark] of [...page.querySelectorAll<HTMLElement>('.mark')].entries()) {
      const done = Math.min(1, Math.max(0, drawn[side] - i));
      if (mark.classList.contains('ring')) mark.style.opacity = String(done);
      else mark.style.clipPath = `inset(0 ${100 * (1 - done)}% 0 0)`;
    }
  }
}

async function shoot(page: Page, { left, count, moments }: { left: number; count: number; moments: Moment[] }, folder: string): Promise<Shot[]> {
  const shots: Shot[] = [];
  for (const [frame, moment] of moments.entries()) {
    if (frame > 0 && isDeepStrictEqual(moment, moments[frame - 1])) continue;
    await page.evaluate(draw, { left, count, moment });
    const file = path.join(folder, `place-${frame}.jpg`);
    await takePicture(page, { path: file, type: 'jpeg', quality: 95 });
    shots.push({ file, at: frame / FPS });
  }
  return shots;
}

function insidePicture(place: Place): Place {
  const trimmedOn = (side: Side, areas: Changed[]): Changed[] => {
    const [width, height] = [widthOf(place[side]), place[side].sharp.reduce((sum, slice) => sum + slice.height, 0)];
    return areas.map(({ left, top, right, bottom, empty }) => ({ left: Math.max(0, left), top: Math.max(0, top), right: Math.min(width, right), bottom: Math.min(height, bottom), empty }));
  };
  const trimmed = ({ before, after }: Place['changed']): Place['changed'] => ({ before: trimmedOn('before', before), after: trimmedOn('after', after) });
  return { ...place, changed: trimmed(place.changed), ...(place.others && { others: place.others.map(trimmed) }) };
}

export async function filmPlace(browser: Browser, place: Place, { file, folder }: { file: string; folder: string }): Promise<void> {
  if (SIDES.some((side) => place.changed[side].some(({ right }) => right > widthOf(place[side]) + LOOSE_FIT))) throw new CouldNotRun('The change is further to the right than one of the two pictures.');
  const scene = sceneOf(insidePicture(place), Math.max(widthOf(place.before), widthOf(place.after)));
  const [wide, tall] = [Math.min(scene.width, MOST_WIDTH) * SHARPNESS, 2 * Math.round((Math.min(scene.width, MOST_WIDTH) * scene.height) / scene.width)];
  await fs.mkdir(folder, { recursive: true });
  const page = await browser.newPage({ viewport: { width: scene.width, height: 2 * scene.height }, deviceScaleFactor: wide / scene.width });
  try {
    await page.setContent(`${STYLE}${sceneHtml(scene, place)}`);
    await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
    const moments = momentsOf(scene);
    const shots = await shoot(page, { left: scene.left, count: scene.parts.length, moments }, folder);
    const inputs = await reelsOf([shots], { opening: 0, count: moments.length });
    await encode(inputs, [`[0:v]scale=${wide}:${2 * tall}:flags=lanczos[stacked]`], { stacked: file }, scene.parts.length > 1 ? 0 : 1);
  } finally {
    await page.close();
  }
}
