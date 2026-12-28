import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { BAR_HEIGHT, type Bar } from './captions.ts';
import { CouldNotRun, messageOf } from '../errors.ts';
import { FPS, SHARPNESS, type Shot } from './screencast.ts';
import type { Spot } from './close-up.ts';

const MAX_WIDTH = 640;
const PHONE_WIDE = 440;
const LAST_CAPTION = 2.4;
const ZOOM = { at: 0.3, lasts: 0.9, least: 1.15 };
const FAINT = 16;
const run = promisify(execFile);

export interface Footage {
  shots: Shot[];
  captions: Shot[];
  view: Spot;
  whole: { width: number; height: number };
}

const widthOf = (view: Spot): number => Math.min(view.width, MAX_WIDTH) * SHARPNESS;

export function barOf(view: Spot): Bar {
  const width = Math.min(view.width, PHONE_WIDE);
  return { width, scale: widthOf(view) / width };
}

const placed = (at: number, length: number, most: number): number => Math.max(0, Math.min(most - length, at));

export function startOf(view: Spot, whole: Footage['whole']): Spot {
  const larger = Math.min(whole.width / view.width, whole.height / view.height);
  if (larger < ZOOM.least) return view;
  const [width, height] = [view.width * larger, view.height * larger];
  return { width, height, x: placed(view.x + (view.width - width) / 2, width, whole.width), y: placed(view.y + (view.height - height) / 2, height, whole.height) };
}

function filterFor({ view, whole }: Pick<Footage, 'view' | 'whole'>): string {
  const from = startOf(view, whole);
  const wide = widthOf(view);
  const bar = 2 * Math.round((BAR_HEIGHT * barOf(view).scale) / 2);
  const tall = 2 * Math.round((view.height * wide) / view.width / 2);
  const moved = `(st(0,clip((t-${ZOOM.at})/${ZOOM.lasts},0,1))*0+pow(ld(0),2)*(3-2*ld(0)))`;
  const between = (a: number, b: number): string => `(${a}+(${b - a})*${moved})`;
  const scale = `(${wide}/${between(from.width, view.width)})`;
  return [
    `color=0x0d1117:s=${wide}x${tall + bar}:r=${FPS},format=gbrp[stage]`,
    `[0:v]format=gbrap,scale=w='2*round(${whole.width / 2}*${scale})':h='2*round(${whole.height / 2}*${scale})':eval=frame:flags=bicubic[page]`,
    `[stage][page]overlay=x='-${between(from.x, view.x)}*${scale}':y='-${between(from.y, view.y)}*${scale}':format=gbrp:shortest=1[seen]`,
    `[1:v]scale=${wide}:${bar},format=gbrap[bar]`,
    `[seen][bar]overlay=0:${tall}:format=gbrp:shortest=1`,
  ].join(';');
}

interface Length {
  start: number;
  opening: number;
  count: number;
}

async function reel(shots: Shot[], { start, opening, count }: Length, folder: string): Promise<string[]> {
  await fs.mkdir(folder);
  const files = shots.map(({ file }) => path.resolve(file));
  const pattern = `%d${path.extname(files[0] ?? '')}`;
  let shown = 0;
  for (let n = 0; n < count; n++) {
    while ((shots[shown + 1]?.at ?? Infinity) <= start + Math.max(0, n / FPS - opening) + 0.001) shown++;
    await fs.symlink(files[shown] ?? '', path.join(folder, pattern.replace('%d', String(n))));
  }
  return ['-framerate', String(FPS), '-i', path.join(folder, pattern)];
}

export async function makeClip({ shots, captions, view, whole }: Footage, file: string): Promise<void> {
  const start = captions[0]?.at ?? 0;
  const opening = startOf(view, whole) === view ? 0 : ZOOM.at + ZOOM.lasts;
  const length = { start, opening, count: Math.ceil((opening + (captions.at(-1)?.at ?? start) - start + LAST_CAPTION) * FPS) };
  try {
    const inputs = [await reel(shots, length, `${shots[0]?.file}-reel`), await reel(captions, length, `${captions[0]?.file}-reel`)].flat();
    await run('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', filterFor({ view, whole }), '-c:v', 'libwebp_anim', '-quality', '92', '-compression_level', '3', '-pix_fmt', 'yuv420p', '-loop', '0', file]);
  } catch (error) {
    console.error(messageOf(error));
    throw new CouldNotRun("Couldn't make the clip. The log says why.", { cause: error });
  }
}

export async function isEmpty(shot: Shot | undefined, spot: Spot): Promise<boolean> {
  const [x, y, width, height] = [spot.x, spot.y, spot.width, spot.height].map((length) => length * SHARPNESS);
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', shot?.file ?? '', '-vf', `crop=${width}:${height}:${x}:${y}`, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: Infinity });
  const shades = stdout.toSorted();
  return (shades.at(-1) ?? 0) - (shades[0] ?? 0) < FAINT;
}
