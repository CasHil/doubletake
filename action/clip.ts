import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { BAR_HEIGHT, type Bar } from './captions.ts';
import { CouldNotRun, messageOf } from './errors.ts';
import { FPS, SHARPNESS, type Shot } from './film.ts';
import type { Spot } from './focus.ts';

const MAX_WIDTH = 640;
const PHONE_WIDE = 440;
const LAST_CAPTION = 2.4;
const FAINT = 16;
const run = promisify(execFile);

export interface Footage {
  shots: Shot[];
  captions: Shot[];
  view: Spot;
}

const widthOf = (view: Spot): number => Math.min(view.width, MAX_WIDTH) * SHARPNESS;

export function barOf(view: Spot): Bar {
  const width = Math.min(view.width, PHONE_WIDE);
  return { width, scale: widthOf(view) / width };
}

function filterFor(view: Spot): string {
  const wide = widthOf(view);
  const tall = 2 * Math.round((view.height * wide) / view.width / 2);
  const bar = 2 * Math.round((BAR_HEIGHT * barOf(view).scale) / 2);
  const [x, y, width, height] = [view.x, view.y, view.width, view.height].map((length) => length * SHARPNESS);
  return [
    `[0:v]crop=${width}:${height}:${x}:${y},scale=${wide}:${tall}:flags=bicubic,pad=iw:ih+${bar}[page]`,
    `[1:v]scale=${wide}:${bar}[bar]`,
    `[page][bar]overlay=0:${tall}:format=gbrp:shortest=1`,
  ].join(';');
}

async function reel(shots: Shot[], { start, count }: { start: number; count: number }, folder: string): Promise<string[]> {
  await fs.mkdir(folder);
  const files = shots.map(({ file }) => path.resolve(file));
  const pattern = `%d${path.extname(files[0] ?? '')}`;
  let shown = 0;
  for (let n = 0; n < count; n++) {
    while ((shots[shown + 1]?.at ?? Infinity) <= start + n / FPS + 0.001) shown++;
    await fs.symlink(files[shown] ?? '', path.join(folder, pattern.replace('%d', String(n))));
  }
  return ['-framerate', String(FPS), '-i', path.join(folder, pattern)];
}

export async function makeClip({ shots, captions, view }: Footage, file: string): Promise<void> {
  const start = captions[0]?.at ?? 0;
  const length = { start, count: Math.ceil(((captions.at(-1)?.at ?? start) - start + LAST_CAPTION) * FPS) };
  try {
    const inputs = [await reel(shots, length, `${shots[0]?.file}-reel`), await reel(captions, length, `${captions[0]?.file}-reel`)].flat();
    await run('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', filterFor(view), '-c:v', 'libwebp_anim', '-quality', '92', '-compression_level', '3', '-pix_fmt', 'yuv420p', '-loop', '0', file]);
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
