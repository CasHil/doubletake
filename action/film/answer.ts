import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Spot } from './close-up.ts';
import type { Moment } from './line-up.ts';
import type { Shot } from './screencast.ts';

const run = promisify(execFile);
export const CELL = 4;
const VISIBLE = 24;
const FEWEST = 5;
const PRESSED = 8;
const LARGE = 0.5;
const SOON = 1;
const WAVE = 0.5;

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

export async function smallPictures({ folder }: Pick<Filmed, 'folder'>, across: number, down: number): Promise<Small> {
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-lowres', '3', '-i', path.join(folder, 'shot-%d.jpg'), '-fps_mode', 'passthrough', '-vf', `scale=${across}:${down}`, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: Infinity });
  const size = across * down;
  return Array.from({ length: stdout.length / size }, (_, i) => stdout.subarray(i * size, (i + 1) * size));
}

const differs = (one: Uint8Array, other: Uint8Array, i: number): boolean => Math.abs((one[i] ?? 0) - (other[i] ?? 0)) > VISIBLE;

function cellOf(i: number, across: number): [number, number] {
  return [((i % across) + 0.5) * CELL, (Math.floor(i / across) + 0.5) * CELL];
}

const holds = ({ x, y, width, height }: Spot, left: number, top: number): boolean => left >= x && top >= y && left <= x + width && top <= y + height;

interface Area {
  across: number;
  own: Spot | null;
  covered: Spot | null;
}

function changed(before: Uint8Array, after: Uint8Array, { across, own }: Area): Pick<Change, 'inside' | 'outside'> {
  const cells = { inside: 0, outside: 0 };
  for (const i of after.keys()) {
    if (!differs(before, after, i)) continue;
    const isInside = own !== null && holds(own, ...cellOf(i, across));
    if (isInside || !own) cells.inside++;
    if (!isInside) cells.outside++;
  }
  return cells;
}

function lastingChange(pictures: Picture[], { cue, until, next }: { cue: number; until: number; next: number }, { across, own, covered }: Area): number | null {
  const before = pictures.findLast(({ at }) => at < cue);
  const last = pictures.findLast(({ at }) => at <= Math.max(until, cue + WAVE));
  if (!own || !covered || !before || !last || next < cue + WAVE) return null;
  const lasting = [...last.small.keys()].filter((i) => differs(before.small, last.small, i) && holds(own, ...cellOf(i, across)) && !holds(covered, ...cellOf(i, across)));
  if (lasting.length < FEWEST) return null;
  const at = pictures.find((picture) => picture.at > cue && lasting.filter((i) => !differs(picture.small, last.small, i)).length >= lasting.length * LARGE)?.at ?? Infinity;
  return at <= until ? at : null;
}

export interface Played {
  moment: Moment;
  covered: Spot | null;
  own: Spot | null;
  found: number;
  isSeen: boolean;
}

interface Change {
  at: number;
  inside: number;
  outside: number;
}

function changesIn(pictures: Picture[], cue: number, area: Area): Change[] {
  return pictures.flatMap(({ at, small }, i) => {
    const before = pictures[i - 1];
    return before && at > cue ? [{ at, ...changed(before.small, small, area) }] : [];
  });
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

function pressedAt({ cue, end }: Moment, changes: Change[]): number {
  return changes.find(({ at, inside, outside }) => Math.max(inside, outside) >= PRESSED && at < Math.min(end, cue + SOON))?.at ?? cue;
}

function withAnswer(moment: Moment, { elsewhere, onItself }: Record<'elsewhere' | 'onItself', number | null>, found: number): Moment {
  const answer = elsewhere ?? onItself;
  return { ...moment, answer, isOnItself: elsewhere === null, end: answer !== null && answer > moment.end ? (answer + found) / 2 : moment.end };
}

type Next = Pick<Played, 'found' | 'isSeen'> & { moment: Pick<Moment, 'aim'> };

const NO_NEXT: Next = { found: 0, isSeen: false, moment: { aim: Infinity } };

function momentOf({ moment, own, covered }: Played, next: Next, pictures: Picture[], across: number): Moment {
  if (moment.stopped) return moment;
  const area = { across, own, covered };
  const foundBy = Math.max(moment.end, moment.looks ? 0 : next.found);
  const during = pictures.filter(({ at }) => at <= moment.end || at < foundBy);
  const changes = changesIn(during, moment.cue, area);
  const pressed = { ...moment, cue: pressedAt(moment, changes) };
  if (moment.looks) return pressed;
  const onItself = lastingChange(pictures, { cue: pressed.cue, until: during.at(-1)?.at ?? 0, next: next.moment.aim }, area);
  return withAnswer(pressed, { elsewhere: answerOf(moment, changes, next.isSeen), onItself }, foundBy);
}

const startingAt = (start: number, moment: Moment): Moment => ({ ...moment, start, aim: Math.max(start, moment.aim), arrival: Math.max(start, moment.arrival) });

export async function answersIn(filmed: Filmed, played: Played[]): Promise<Moment[]> {
  const [across, down] = [Math.ceil(filmed.window.width / CELL), Math.ceil(filmed.window.height / CELL)];
  const pictures = (await smallPictures(filmed, across, down)).flatMap((small, i) => (filmed.shots[i] ? [{ at: filmed.shots[i].at, small }] : []));
  const moments = played.map((step, n) => momentOf(step, played[n + 1] ?? NO_NEXT, pictures, across));
  return moments.map((moment, n) => startingAt(Math.max(moment.start, moments[n - 1]?.end ?? 0), moment));
}
