import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Both } from '../../format/results.ts';
import { BAR_HEIGHT, type Bar } from './captions.ts';
import { CouldNotRun, messageOf } from '../errors.ts';
import { FPS, SHARPNESS, type Shot } from './screencast.ts';
import type { Spot } from './close-up.ts';

const MAX_WIDTH = 640;
const PHONE_WIDE = 440;
const LAST_CAPTION = 2.4;
const ZOOM = { at: 0.3, lasts: 0.9, least: 1.15 };
const FAINT = 16;
const GAP = 16;
const GAP_COLOUR = '0x30363d';
const MAX_SIDE_BY_SIDE = 1760;
const QUALITY = ['-c:v', 'libwebp_anim', '-quality', '92', '-compression_level', '3', '-pix_fmt', 'yuv420p', '-loop', '0'];
const run = promisify(execFile);

export interface Footage {
  shots: Shot[];
  captions: Shot[];
  view: Spot;
  whole: { width: number; height: number };
  verdictAt: number;
}

export interface Shared {
  captions: Shot[];
  until: number;
}

const widthOf = (view: Spot): number => Math.min(view.width, MAX_WIDTH) * SHARPNESS;

export function barOf(view: Spot): Bar {
  const width = Math.min(view.width, PHONE_WIDE);
  return { width, scale: widthOf(view) / width };
}

export function sharedBarOf(view: Spot): Bar {
  const { scale } = barOf(view);
  return { width: Math.round((2 * widthOf(view) + GAP) / scale), scale };
}

const placed = (at: number, length: number, most: number): number => Math.max(0, Math.min(most - length, at));

export function startOf(view: Spot, whole: Footage['whole']): Spot {
  const larger = Math.min(whole.width / view.width, whole.height / view.height);
  if (larger < ZOOM.least) return view;
  const [width, height] = [view.width * larger, view.height * larger];
  return { width, height, x: placed(view.x + (view.width - width) / 2, width, whole.width), y: placed(view.y + (view.height - height) / 2, height, whole.height) };
}

const barTall = (view: Spot): number => 2 * Math.round((BAR_HEIGHT * barOf(view).scale) / 2);

function sideFilter({ view, whole }: Footage, side: number): string {
  const from = startOf(view, whole);
  const wide = widthOf(view);
  const bar = barTall(view);
  const tall = 2 * Math.round((view.height * wide) / view.width / 2);
  const moved = `(st(0,clip((t-${ZOOM.at})/${ZOOM.lasts},0,1))*0+pow(ld(0),2)*(3-2*ld(0)))`;
  const between = (a: number, b: number): string => `(${a}+(${b - a})*${moved})`;
  const scale = `(${wide}/${between(from.width, view.width)})`;
  return [
    `color=0x0d1117:s=${wide}x${tall + bar}:r=${FPS},format=gbrp[stage${side}]`,
    `[${2 * side}:v]format=gbrap,scale=w='2*round(${whole.width / 2}*${scale})':h='2*round(${whole.height / 2}*${scale})':eval=frame:flags=bicubic[page${side}]`,
    `[stage${side}][page${side}]overlay=x='-${between(from.x, view.x)}*${scale}':y='-${between(from.y, view.y)}*${scale}':format=gbrp:shortest=1[seen${side}]`,
    `[${2 * side + 1}:v]scale=${wide}:${bar},format=gbrap[bar${side}]`,
    `[seen${side}][bar${side}]overlay=0:${tall}:format=gbrp:shortest=1[side${side}]`,
  ].join(';');
}

function bothFilter(view: Spot, shared: { until: number } | null): string {
  const wide = 2 * widthOf(view) + GAP;
  const bar = shared ? [`[4:v]scale=${wide}:${barTall(view)}[shared]`, `[pair][shared]overlay=0:H-h:enable='lt(t+0.001,${shared.until})'[captioned]`] : ['[pair]null[captioned]'];
  return [
    '[side0]split[left][top]',
    '[side1]split[right][bottom]',
    '[top][bottom]vstack[stacked]',
    `[left]pad=iw+${GAP}:color=${GAP_COLOUR}[padded]`,
    '[padded][right]hstack[pair]',
    ...bar,
    `[captioned]scale=${Math.min(wide, MAX_SIDE_BY_SIDE)}:-2:flags=lanczos[sideBySide]`,
  ].join(';');
}

interface Length {
  opening: number;
  count: number;
}

async function reel(shots: Shot[], { opening, count }: Length, folder: string): Promise<string[]> {
  await fs.mkdir(folder);
  const files = shots.map(({ file }) => path.resolve(file));
  const pattern = `%d${path.extname(files[0] ?? '')}`;
  let shown = 0;
  for (let n = 0; n < count; n++) {
    while ((shots[shown + 1]?.at ?? Infinity) <= Math.max(0, n / FPS - opening) + 0.001) shown++;
    await fs.symlink(files[shown] ?? '', path.join(folder, pattern.replace('%d', String(n))));
  }
  return ['-framerate', String(FPS), '-i', path.join(folder, pattern)];
}

function lengthOf({ view, whole, verdictAt }: Footage): Length {
  const opening = startOf(view, whole) === view ? 0 : ZOOM.at + ZOOM.lasts;
  return { opening, count: Math.ceil((opening + verdictAt + LAST_CAPTION) * FPS) };
}

const reelsOf = (all: Shot[][], length: Length): Promise<string[][]> => Promise.all(all.map((shots) => reel(shots, length, `${shots[0]?.file}-reel`)));

async function encode(inputs: string[][], filters: string[], outputs: Record<string, string>): Promise<void> {
  const files = Object.entries(outputs).flatMap(([label, file]) => ['-map', `[${label}]`, ...QUALITY, file]);
  try {
    await run('ffmpeg', ['-loglevel', 'error', '-y', ...inputs.flat(), '-filter_complex', filters.join(';'), ...files]);
  } catch (error) {
    console.error(messageOf(error));
    throw new CouldNotRun("Couldn't make the clip. The log says why.", { cause: error });
  }
}

export async function makeClip(footage: Footage, file: string): Promise<void> {
  const inputs = await reelsOf([footage.shots, footage.captions], lengthOf(footage));
  await encode(inputs, [sideFilter(footage, 0)], { side0: file });
}

export async function makeBoth([before, after]: [Footage, Footage], shared: Shared | null, files: Both): Promise<void> {
  const length = lengthOf(before);
  const inputs = await reelsOf([before.shots, before.captions, after.shots, after.captions, ...(shared ? [shared.captions] : [])], length);
  const filters = [sideFilter(before, 0), sideFilter(after, 1), bothFilter(before.view, shared && { until: length.opening + shared.until })];
  await encode(inputs, filters, { ...files });
}

export async function isEmpty(shot: Shot | undefined, spot: Spot): Promise<boolean> {
  const [x, y, width, height] = [spot.x, spot.y, spot.width, spot.height].map((length) => length * SHARPNESS);
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', shot?.file ?? '', '-vf', `crop=${width}:${height}:${x}:${y}`, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: Infinity });
  const shades = stdout.toSorted();
  return (shades.at(-1) ?? 0) - (shades[0] ?? 0) < FAINT;
}
