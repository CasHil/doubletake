import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { CaptionBar } from './captions.ts';
import type { Spot } from './focus.ts';
import { CouldNotRun, messageOf } from './errors.ts';

const FPS = 12;
const MAX_WIDTH = 720;
const LAST_CAPTION = 2.2;
const LONGEST_FREEZE = 60;
const FAINT = 16;
const PALETTE = 'split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4';

export interface Footage {
  video: string;
  start: number;
  view: Spot;
  bar: CaptionBar;
}

function filterFor({ start, view: { x, y, width, height: tall }, bar: { height, captions } }: Omit<Footage, 'video'>): string {
  const captioned = captions.map(
    ({ from, to }, i) => `[v${i}][${i + 1}:v]overlay=0:H-h:enable='gte(t,${from.toFixed(2)})*lt(t,${to.toFixed(2)})'[v${i + 1}]`,
  );
  const end = (captions.at(-1)?.from ?? 0) + LAST_CAPTION;
  return [
    `[0:v]fps=${FPS},trim=start=${start.toFixed(2)},setpts=PTS-STARTPTS,crop=${width}:${tall}:${x}:${y},tpad=stop_mode=clone:stop_duration=${LONGEST_FREEZE},trim=end=${end.toFixed(2)},pad=iw:ih+${height}:0:0:0x111827[v0]`,
    ...captioned,
    `[v${captions.length}]fps=${FPS},scale=${Math.min(width, MAX_WIDTH)}:-1:flags=lanczos,${PALETTE}`,
  ].join(';');
}

export async function makeClip({ video, start, view, bar }: Footage, file: string): Promise<void> {
  const pictures = bar.captions.flatMap(({ picture }) => ['-i', picture]);
  try {
    await promisify(execFile)('ffmpeg', ['-loglevel', 'error', '-y', '-i', video, ...pictures, '-filter_complex', filterFor({ start, view, bar }), file]);
  } catch (error) {
    console.error(messageOf(error));
    throw new CouldNotRun("Couldn't make the clip. The log says why.", { cause: error });
  }
}

export async function endsEmpty(video: string, { x, y, width, height }: Spot): Promise<boolean> {
  const { stdout } = await promisify(execFile)(
    'ffmpeg',
    ['-loglevel', 'error', '-i', video, '-vf', `fps=4,crop=${width}:${height}:${x}:${y}`, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'],
    { encoding: 'buffer', maxBuffer: Infinity },
  );
  const last = stdout.subarray(-width * height).toSorted();
  return (last.at(-1) ?? 0) - (last[0] ?? 0) < FAINT;
}
