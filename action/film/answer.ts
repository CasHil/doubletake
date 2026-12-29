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
const PRESSED = 8;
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

const holds = ({ x, y, width, height }: Spot, left: number, top: number): boolean => left >= x && top >= y && left <= x + width && top <= y + height;

function changed(before: Uint8Array, after: Uint8Array, across: number, own: Spot | null): Pick<Change, 'inside' | 'outside'> {
  const cells = { inside: 0, outside: 0 };
  for (let i = 0; i < after.length; i++) {
    if (Math.abs((after[i] ?? 0) - (before[i] ?? 0)) <= VISIBLE) continue;
    const [x, y] = [((i % across) + 0.5) * CELL, (Math.floor(i / across) + 0.5) * CELL];
    const isInside = own !== null && holds(own, x, y);
    if (isInside || !own) cells.inside++;
    if (!isInside) cells.outside++;
  }
  return cells;
}

export interface Played {
  moment: Moment;
  own: Spot | null;
  found: number;
  isSeen: boolean;
}

interface Change {
  at: number;
  inside: number;
  outside: number;
}

const largeOnes = (changes: Change[]): Change[] => {
  const most = Math.max(...changes.map(({ outside }) => outside));
  return changes.filter(({ outside }) => outside >= FEWEST && outside >= most * LARGE);
};

function answerOf({ end }: Moment, changes: Change[], isSeen: boolean): number | null {
  const late = largeOnes(changes.filter(({ at }) => at > end));
  if (isSeen && late.length > 0) return late.at(-1)?.at ?? null;
  const large = largeOnes(changes);
  return (large.find(({ at }) => at > end) ?? large.at(-1))?.at ?? null;
}

function answered(moment: Moment, changes: Change[], { found, isSeen }: Pick<Played, 'found' | 'isSeen'>): Moment {
  const cue = changes.find(({ at, inside, outside }) => Math.max(inside, outside) >= PRESSED && at < Math.min(moment.end, moment.cue + SOON))?.at ?? moment.cue;
  if (moment.looks) return { ...moment, cue };
  const answer = answerOf(moment, changes, isSeen);
  return { ...moment, cue, answer, end: answer !== null && answer > moment.end ? (answer + found) / 2 : moment.end };
}

const startingAt = (start: number, moment: Moment): Moment => ({ ...moment, start, aim: Math.max(start, moment.aim), arrival: Math.max(start, moment.arrival) });

export async function answersIn(filmed: Filmed, played: Played[]): Promise<Moment[]> {
  const [across, down] = [Math.ceil(filmed.window.width / CELL), Math.ceil(filmed.window.height / CELL)];
  const small = await smallPictures(filmed, across, down);
  const moments = played.map(({ moment, own }, n) => {
    if (moment.stopped) return moment;
    const found = Math.max(moment.end, moment.looks ? 0 : played[n + 1]?.found ?? 0);
    const changes = filmed.shots.flatMap(({ at }, i) => {
      const [before, after] = [small[i - 1], small[i]];
      return before && after && at > moment.cue && (at <= moment.end || at < found) ? [{ at, ...changed(before, after, across, own) }] : [];
    });
    return answered(moment, changes, { found, isSeen: played[n + 1]?.isSeen ?? false });
  });
  return moments.map((moment, n) => startingAt(Math.max(moment.start, moments[n - 1]?.end ?? 0), moment));
}
