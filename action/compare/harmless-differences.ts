import type { Change } from './line-diff.ts';
import { rowAt, type Picture } from './pixels.ts';

const AROUND = 2;
const FURTHEST = 2;
const NEIGHBOURS = [-3, 0, 3];
const REDRAWN = { slack: 0.35, unbalance: 0.25 };

interface Area {
  picture: Picture;
  from: number;
  to: number;
}

type Columns = Record<'left' | 'right', number>;
type Pictures = Record<'before' | 'after', Picture>;

function fits(value: number, { near, at, slack }: { near: Buffer[]; at: number; slack: number }): boolean {
  let [low, high] = [Infinity, -Infinity];
  for (const row of near) {
    for (const step of NEIGHBOURS) {
      const other = row[at + step];
      if (other !== undefined) [low, high] = [Math.min(low, other), Math.max(high, other)];
    }
  }
  const room = (high - low) * slack;
  return value >= low - room && value <= high + room;
}

function foundIn(one: Area, other: Area, { left, right, slack = 0 }: Columns & { slack?: number }): boolean {
  const reach = 1 + Math.abs(one.to - one.from - (other.to - other.from));
  for (let y = Math.max(0, one.from - AROUND); y < Math.min(one.picture.height, one.to + AROUND); y += 1) {
    const middle = other.from + y - one.from;
    const near = Array.from({ length: 2 * reach + 1 }, (_, i) => middle - reach + i).filter((row) => row >= 0 && row < other.picture.height).map((row) => rowAt(other.picture, row));
    const row = rowAt(one.picture, y);
    for (let at = left * 3; at < right * 3; at += 1) if (!fits(row[at] ?? 0, { near, at, slack })) return false;
  }
  return true;
}

export function onlyShifted(pictures: Pictures, { before, after, ...columns }: Change & Columns): boolean {
  if (Math.abs(before.to - before.from - (after.to - after.from)) > FURTHEST) return false;
  const [old, now] = [{ picture: pictures.before, ...before }, { picture: pictures.after, ...after }];
  return foundIn(old, now, columns) && foundIn(now, old, columns);
}

function unbalance({ before, after }: Pictures): number {
  let [gained, lost] = [0, 0];
  for (const [at, value] of after.pixels.entries()) {
    const more = value - (before.pixels[at] ?? 0);
    if (more > 0) gained += more;
    else lost -= more;
  }
  return Math.abs(gained - lost) / Math.max(1, gained + lost);
}

export function onlyRedrawn(pictures: Pictures): boolean {
  const { width, height } = pictures.before;
  if (pictures.after.width !== width || pictures.after.height !== height || unbalance(pictures) > REDRAWN.unbalance) return false;
  const [before, after] = [pictures.before, pictures.after].map((picture) => ({ picture, from: 0, to: height }));
  const across = { left: 0, right: width, slack: REDRAWN.slack };
  return before !== undefined && after !== undefined && foundIn(before, after, across) && foundIn(after, before, across);
}
