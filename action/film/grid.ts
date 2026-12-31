import path from 'node:path';
import type { Browser } from 'playwright';
import type { Place } from '../../format/versions.ts';
import { withBrowser } from '../browser/launch.ts';
import { takePicture } from '../browser/screenshot.ts';
import { CELL, smallPictures, type Played } from './answer.ts';
import { escaped, useInter } from './captions.ts';
import { encode, GAP, GAP_COLOUR, lengthOf, reelsOf } from './clip.ts';
import type { Spot } from './close-up.ts';
import { inOneTime, type Reel } from './edit.ts';
import type { Moment, Pace } from './line-up.ts';
import { FPS, SHARPNESS } from './screencast.ts';

const ACROSS = 2;
const WIDEST = 600;
const LABEL_HEIGHT = 88;
const FAINT = 6;
const BELOW = 24;
const WITHOUT_CAPTIONS: Pace = { toRead: 0.3, toLook: 0.8 };
const LABEL = `<style>
  body { margin: 0; height: 100vh; padding: 0 20px; display: flex; align-items: center; gap: 16px; box-sizing: border-box; background: #0d1117; color: #fff; font: 500 30px/1.2 Inter, sans-serif; letter-spacing: -.01em; white-space: nowrap; -webkit-font-smoothing: antialiased }
  b { font-size: 56px; font-weight: 700 }
  span { color: #b1bac4; overflow: hidden; text-overflow: ellipsis }
</style>`;

export interface Labelled {
  letter: string;
  title: string;
  reel: Reel;
}

export interface Grid {
  width: number;
  height: number;
  places: Place[];
}

const standing = (at: number): Moment => ({ start: at, aim: at, arrival: at, cue: at, answer: at, isOnItself: true, end: at, stopped: false, looks: false });

function endingTogether(reels: Reel[]): Reel[] {
  const most = Math.max(...reels.map(({ moments }) => moments.length));
  return reels.map((reel) => {
    const at = reel.moments[0]?.moment.start ?? 0;
    const waits = Array.from({ length: most - reel.moments.length }, (): Played => ({ moment: standing(at), covered: null, own: null, found: at, isSeen: false }));
    return { ...reel, moments: [...waits, ...reel.moments] };
  });
}

const even = (length: number): number => 2 * Math.round(length / 2);

function lastDrawn(picture: Uint8Array, across: number): number {
  const paper = picture.at(-1) ?? 0;
  return Math.floor(picture.findLastIndex((shade) => Math.abs(shade - paper) > FAINT) / across) + 1;
}

async function bottomOf({ folder, window }: Reel): Promise<number> {
  const [across, down] = [Math.ceil(window.width / CELL), Math.ceil(window.height / CELL)];
  const pictures = await smallPictures({ folder }, across, down);
  return Math.max(...pictures.map((picture) => lastDrawn(picture, across))) * CELL + BELOW;
}

async function viewOf(reels: Reel[], { width, height }: Reel['window']): Promise<Spot> {
  const bottoms = await Promise.all(reels.map(bottomOf));
  return { x: 0, y: 0, width, height: Math.min(height, even(Math.max(width / 2, ...bottoms))) };
}

const filmWide = ({ width }: Pick<Spot, 'width'>): number => Math.min(SHARPNESS * width, WIDEST);

function layOut(view: Spot, count: number): Grid {
  const width = filmWide(view);
  const height = even((view.height * width) / view.width);
  const [across, down] = [width + GAP, LABEL_HEIGHT + height + GAP];
  const places = Array.from({ length: count }, (_, i) => ({ x: (i % ACROSS) * across, y: Math.floor(i / ACROSS) * down + LABEL_HEIGHT, width, height }));
  return { width: Math.min(count, ACROSS) * across - GAP, height: Math.ceil(count / ACROSS) * down - GAP, places };
}

async function drawLabel(browser: Browser, { letter, title, reel }: Labelled): Promise<string> {
  const width = filmWide(reel.window);
  const page = await browser.newPage({ viewport: { width, height: LABEL_HEIGHT } });
  await page.setContent(`${LABEL}<b>${escaped(letter)}</b><span>${escaped(title)}</span>`);
  await useInter(page);
  const file = path.join(reel.folder, 'label.png');
  await takePicture(page, { path: file });
  await page.close();
  return file;
}

async function encodeGrid(films: string[][], labels: string[], { file, places, part }: Pick<Grid, 'places'> & { file: string; part: number }): Promise<void> {
  const cells = places.map(({ width, height }, i) =>
    `[${i}:v]crop=iw:ih*${part}:0:0,scale=${width}:${height}:flags=lanczos,format=gbrp[film${i}];[${films.length + i}:v]format=gbrp[label${i}];[label${i}][film${i}]vstack=shortest=1[cell${i}]`);
  const layout = places.map(({ x, y }) => `${x}_${y - LABEL_HEIGHT}`).join('|');
  await encode([...films, ...labels.map((label) => ['-loop', '1', '-framerate', String(FPS), '-i', label])], [
    ...cells,
    `${cells.map((_, i) => `[cell${i}]`).join('')}${cells.length === 1 ? 'null' : `xstack=inputs=${cells.length}:layout=${layout}:fill=${GAP_COLOUR}`}[grid]`,
  ], { grid: file });
}

export async function editGrid(films: [Labelled, ...Labelled[]], file: string): Promise<Grid> {
  const reels = await inOneTime(endingTogether(films.map(({ reel }) => reel)), WITHOUT_CAPTIONS);
  const { window } = films[0].reel;
  const view = await viewOf(reels, window);
  const grid = layOut(view, films.length);
  const verdictAt = Math.max(...reels.flatMap(({ captions }) => captions.lines.map(({ at }) => at)));
  const labels = await withBrowser((browser) => Promise.all(films.map((one) => drawLabel(browser, one))));
  await encodeGrid(await reelsOf(reels.map(({ shots }) => shots), lengthOf({ view, whole: window, verdictAt })), labels, { file, places: grid.places, part: view.height / window.height });
  return grid;
}
