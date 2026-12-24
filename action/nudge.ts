import type { Change } from './align.ts';
import { rowAt, type Picture } from './picture.ts';

const AROUND = 2;
const FURTHEST = 2;
const TOLERANCE = 48;
const NEIGHBOURS = [-3, 0, 3];

interface Area {
  picture: Picture;
  from: number;
  to: number;
}

type Columns = Record<'left' | 'right', number>;

function fits(value: number, near: Buffer[], at: number): boolean {
  let [low, high] = [Infinity, -Infinity];
  for (const row of near) {
    for (const step of NEIGHBOURS) {
      const other = row[at + step];
      if (other !== undefined) [low, high] = [Math.min(low, other), Math.max(high, other)];
    }
  }
  return value >= low - TOLERANCE && value <= high + TOLERANCE;
}

function foundIn(one: Area, other: Area, { left, right }: Columns): boolean {
  const reach = 1 + Math.abs(one.to - one.from - (other.to - other.from));
  for (let y = Math.max(0, one.from - AROUND); y < Math.min(one.picture.height, one.to + AROUND); y += 1) {
    const middle = other.from + y - one.from;
    const near = Array.from({ length: 2 * reach + 1 }, (_, i) => middle - reach + i).filter((row) => row >= 0 && row < other.picture.height).map((row) => rowAt(other.picture, row));
    const row = rowAt(one.picture, y);
    for (let at = left * 3; at < right * 3; at += 1) if (!fits(row[at] ?? 0, near, at)) return false;
  }
  return true;
}

export function onlyNudged(pictures: Record<'before' | 'after', Picture>, { before, after, ...columns }: Change & Columns): boolean {
  if (Math.abs(before.to - before.from - (after.to - after.from)) > FURTHEST) return false;
  const [old, now] = [{ picture: pictures.before, ...before }, { picture: pictures.after, ...after }];
  return foundIn(old, now, columns) && foundIn(now, old, columns);
}
