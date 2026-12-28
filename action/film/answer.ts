import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Spot } from './close-up.ts';
import type { Moment } from './line-up.ts';
import type { Shot } from './screencast.ts';

const run = promisify(execFile);
const CELL = 4;
const VISIBLE = 24;
const FEWEST = 5;
const LARGE = 0.5;
const SOON = 1;

export interface Filmed {
  folder: string;
  shots: Shot[];
  window: { width: number; height: number };
}

type Small = Uint8Array[];

async function smallPictures({ folder }: Pick<Filmed, 'folder'>, across: number, down: number): Promise<Small> {
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-lowres', '3', '-i', path.join(folder, 'shot-%d.jpg'), '-fps_mode', 'passthrough', '-vf', `scale=${across}:${down}`, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: Infinity });
  const size = across * down;
  return Array.from({ length: stdout.length / size }, (_, i) => stdout.subarray(i * size, (i + 1) * size));
}

function changedCells(before: Uint8Array, after: Uint8Array, across: number, own: Spot | null): number {
  let changed = 0;
  for (let i = 0; i < after.length; i++) {
    if (Math.abs((after[i] ?? 0) - (before[i] ?? 0)) <= VISIBLE) continue;
    const [x, y] = [((i % across) + 0.5) * CELL, (Math.floor(i / across) + 0.5) * CELL];
    if (!own || x < own.x || y < own.y || x > own.x + own.width || y > own.y + own.height) changed++;
  }
  return changed;
}

export async function answersIn(filmed: Filmed, moments: { moment: Moment; own: Spot | null }[]): Promise<Moment[]> {
  const [across, down] = [Math.ceil(filmed.window.width / CELL), Math.ceil(filmed.window.height / CELL)];
  const small = await smallPictures(filmed, across, down);
  return moments.map(({ moment, own }) => {
    if (moment.stopped) return moment;
    const changes = filmed.shots.flatMap(({ at }, i) => {
      const [before, after] = [small[i - 1], small[i]];
      return before && after && at > moment.cue && at <= moment.end ? [{ at, all: changedCells(before, after, across, null), cells: changedCells(before, after, across, own) }] : [];
    });
    const seen = changes.find(({ at, all }) => all >= FEWEST && at < moment.cue + SOON)?.at ?? moment.cue;
    if (moment.looks) return { ...moment, cue: seen };
    const most = Math.max(0, ...changes.map(({ cells }) => cells));
    const answer = most < FEWEST ? undefined : changes.findLast(({ cells }) => cells >= most * LARGE);
    return { ...moment, cue: seen, answer: answer?.at ?? null };
  });
}
