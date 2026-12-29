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
const WAVE = 0.55;

export interface Filmed {
  folder: string;
  shots: Shot[];
  window: { width: number; height: number };
}

type Small = Uint8Array[];

interface Picture {
  at: number;
  small: Uint8Array;
}

async function smallPictures({ folder }: Pick<Filmed, 'folder'>, across: number, down: number): Promise<Small> {
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-lowres', '3', '-i', path.join(folder, 'shot-%d.jpg'), '-fps_mode', 'passthrough', '-vf', `scale=${across}:${down}`, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: Infinity });
  const size = across * down;
  return Array.from({ length: stdout.length / size }, (_, i) => stdout.subarray(i * size, (i + 1) * size));
}

const differs = (one: Uint8Array, other: Uint8Array, i: number): boolean => Math.abs((one[i] ?? 0) - (other[i] ?? 0)) > VISIBLE;

function cellOf(i: number, across: number): [number, number] {
  return [((i % across) + 0.5) * CELL, (Math.floor(i / across) + 0.5) * CELL];
}

const holds = ({ x, y, width, height }: Spot, left: number, top: number): boolean => left >= x && top >= y && left <= x + width && top <= y + height;

function changed(before: Uint8Array, after: Uint8Array, across: number, own: Spot | null): Pick<Change, 'inside' | 'outside'> {
  const cells = { inside: 0, outside: 0 };
  for (let i = 0; i < after.length; i++) {
    if (!differs(before, after, i)) continue;
    const isInside = own !== null && holds(own, ...cellOf(i, across));
    if (isInside || !own) cells.inside++;
    if (!isInside) cells.outside++;
  }
  return cells;
}

function lastingChange(pictures: Picture[], cue: number, across: number, own: Spot): number | null {
  const [before, last] = [pictures.findLast(({ at }) => at <= cue), pictures.at(-1)];
  if (!before || !last) return null;
  const lasting = Array.from(last.small.keys()).filter((i) => differs(before.small, last.small, i) && holds(own, ...cellOf(i, across)));
  if (lasting.length < FEWEST) return null;
  return pictures.find(({ at, small }) => at > cue && lasting.filter((i) => !differs(small, last.small, i)).length >= lasting.length * LARGE)?.at ?? null;
}

export interface Played {
  moment: Moment;
  isClick: boolean;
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

function answered(moment: Moment, changes: Change[], { found, isSeen, onItself }: Pick<Played, 'found' | 'isSeen'> & { onItself: number | null }): Moment {
  const cue = changes.find(({ at, inside, outside }) => Math.max(inside, outside) >= PRESSED && at < Math.min(moment.end, moment.cue + SOON))?.at ?? moment.cue;
  if (moment.looks) return { ...moment, cue };
  const elsewhere = answerOf(moment, changes, isSeen);
  const answer = elsewhere ?? onItself;
  return { ...moment, cue, answer, isOnItself: elsewhere === null, end: answer !== null && answer > moment.end ? (answer + found) / 2 : moment.end };
}

const startingAt = (start: number, moment: Moment): Moment => ({ ...moment, start, aim: Math.max(start, moment.aim), arrival: Math.max(start, moment.arrival) });

export async function answersIn(filmed: Filmed, played: Played[]): Promise<Moment[]> {
  const [across, down] = [Math.ceil(filmed.window.width / CELL), Math.ceil(filmed.window.height / CELL)];
  const pictures = (await smallPictures(filmed, across, down)).flatMap((small, i) => (filmed.shots[i] ? [{ at: filmed.shots[i].at, small }] : []));
  const moments = played.map(({ moment, own, isClick }, n) => {
    if (moment.stopped) return moment;
    const found = Math.max(moment.end, moment.looks ? 0 : played[n + 1]?.found ?? 0);
    const during = pictures.filter(({ at }) => at <= moment.end || at < found);
    const changes = during.flatMap(({ at, small }, i) => {
      const before = during[i - 1];
      return before && at > moment.cue ? [{ at, ...changed(before.small, small, across, own) }] : [];
    });
    const next = played[n + 1]?.moment.aim ?? Infinity;
    const settled = pictures.filter(({ at }) => at <= Math.max(during.at(-1)?.at ?? 0, moment.cue + WAVE));
    const lasting = isClick && own && next >= moment.cue + WAVE ? lastingChange(settled, moment.cue, across, own) : null;
    const onItself = lasting !== null && during.some(({ at }) => at === lasting) ? lasting : null;
    return answered(moment, changes, { found, isSeen: played[n + 1]?.isSeen ?? false, onItself });
  });
  return moments.map((moment, n) => startingAt(Math.max(moment.start, moments[n - 1]?.end ?? 0), moment));
}
