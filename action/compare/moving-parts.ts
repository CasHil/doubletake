import { BYTES, joinTouching, rowAt, touch, type Box, type Picture } from './pixels.ts';

const TILE = 12;
const MOST_OF_PAGE = 0.1;
const SAME_PLACE = 0.7;
const FRINGE = 2;
const GREY = Buffer.from([208, 215, 222]);

interface Tile {
  whole: Box;
  changed: Box;
}

const around = (a: Box, b: Box): Box => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) });

function changedPart(a: Buffer, b: Buffer, { left, right, y }: { left: number; right: number; y: number }): Box | null {
  const differs = (x: number): boolean => a.compare(b, x * BYTES, (x + 1) * BYTES, x * BYTES, (x + 1) * BYTES) !== 0;
  let [from, to] = [left, right];
  while (from < to && !differs(from)) from += 1;
  while (to > from && !differs(to - 1)) to -= 1;
  return from < to ? { left: from, top: y, right: to, bottom: y + 1 } : null;
}

function differingTiles(one: Picture, other: Picture): Tile[] {
  const tiles = new Map<string, Tile>();
  const lefts = Array.from({ length: Math.ceil(one.width / TILE) }, (_, i) => i * TILE);
  for (let y = 0; y < one.height; y += 1) {
    const [a, b] = [rowAt(one, y), rowAt(other, y)];
    if (a.equals(b)) continue;
    const top = y - (y % TILE);
    for (const left of lefts) {
      const right = Math.min(one.width, left + TILE);
      const changed = changedPart(a, b, { left, right, y });
      const known = tiles.get(`${left} ${top}`)?.changed ?? changed;
      if (changed && known) tiles.set(`${left} ${top}`, { whole: { left, top, right, bottom: Math.min(one.height, top + TILE) }, changed: around(known, changed) });
    }
  }
  return [...tiles.values()];
}

const holds = (text: Box, part: Box): boolean => part.left >= text.left - FRINGE && part.right <= text.right + FRINGE && part.top >= text.top - FRINGE && part.bottom <= text.bottom + FRINGE;

const withFringe = ({ left, top, right, bottom }: Box): Box => ({ left: left - FRINGE, top: top - FRINGE, right: right + FRINGE, bottom: bottom + FRINGE });

const areaOf = (boxes: Box[]): number => boxes.reduce((sum, { left, top, right, bottom }) => sum + (right - left) * (bottom - top), 0);

const sameSize = (one: Picture, other: Picture): boolean => one.width === other.width && one.height === other.height;

export function movingParts(one: Picture, other: Picture, texts: Box[]): Box[] | null {
  if (!sameSize(one, other)) return null;
  const tiles = differingTiles(one, other);
  const outsideText = joinTouching(tiles.filter(({ changed }) => !texts.some((text) => holds(text, changed))).map(({ whole }) => whole));
  const moved = [...outsideText, ...tiles.map(({ changed }) => changed)];
  const parts = joinTouching([...outsideText, ...texts.filter((text) => moved.some((box) => touch(box, text))).map(withFringe)]);
  return areaOf(parts) > MOST_OF_PAGE * one.width * one.height ? null : parts;
}

const pixelsOf = ({ left, top, right, bottom }: Box, { width, height }: Picture): Box => ({ left: Math.max(0, Math.floor(left)), top: Math.max(0, Math.floor(top)), right: Math.min(width, Math.ceil(right)), bottom: Math.min(height, Math.ceil(bottom)) });

function cover(picture: Picture, parts: Box[]): Picture {
  const pixels = Buffer.from(picture.pixels);
  for (const part of parts) {
    const { left, top, right, bottom } = pixelsOf(part, picture);
    for (let y = top; y < bottom; y += 1) pixels.fill(GREY, (y * picture.width + left) * BYTES, (y * picture.width + right) * BYTES);
  }
  return { ...picture, pixels };
}

type Sides<T> = Record<'before' | 'after', T>;

export type Text = Box & { text: string };

export interface Side {
  picture: Picture;
  moving: Box[];
  texts: Text[];
}

function samePlace(a: Box, b: Box): boolean {
  const shared = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
  if (shared.left >= shared.right || shared.top >= shared.bottom) return false;
  return areaOf([shared]) >= SAME_PLACE * areaOf([around(a, b)]);
}

const isOneRow = (a: Box, b: Box): boolean => Math.abs(a.top - b.top) <= FRINGE && Math.abs(a.bottom - b.bottom) <= FRINGE && touch(a, b);

function anchoredAlike(a: Box, b: Box): boolean {
  const [left, right] = [b.left - a.left, b.right - a.right];
  return Math.abs(a.top - b.top) <= FRINGE && [left, right, (left + right) / 2].some((shift) => Math.abs(shift) <= 1);
}

function emptyBeside(picture: Picture, part: Box, whole: Box): boolean {
  const [inside, all] = [pixelsOf(part, picture), pixelsOf(whole, picture)];
  const colourAt = (x: number, y: number): Buffer => rowAt(picture, y).subarray(x * BYTES, (x + 1) * BYTES);
  const background = colourAt(inside.left, inside.top);
  for (let y = all.top; y < all.bottom; y += 1) {
    const isBeside = y < inside.top || y >= inside.bottom;
    for (let x = all.left; x < all.right; x += 1) if ((isBeside || x < inside.left || x >= inside.right) && !colourAt(x, y).equals(background)) return false;
  }
  return true;
}

const onlyCountedOn = (one: Text, other: Text): boolean => one.text.replaceAll(/\d/g, '0') === other.text.replaceAll(/\d/g, '0');

function movedOnlyThere(side: Side, other: Side): Box[] {
  const movedThere = other.texts.filter((text) => other.moving.some((part) => holds(part, text)));
  return side.texts.filter((text) => !side.moving.some((part) => holds(part, text)) && movedThere.some((moved) => isOneRow(moved, text) && onlyCountedOn(moved, text))).map(withFringe);
}

export function coverBoth({ before, after }: Sides<Side>): Sides<Picture> {
  const parts = { before: joinTouching([...before.moving, ...movedOnlyThere(before, after)]), after: joinTouching([...after.moving, ...movedOnlyThere(after, before)]) };
  const shared = parts.before.flatMap((one) => parts.after.filter((other) => {
    const whole = around(one, other);
    return (samePlace(one, other) || anchoredAlike(one, other)) && emptyBeside(before.picture, one, whole) && emptyBeside(after.picture, other, whole);
  }).map((other) => around(one, other)));
  return { before: cover(before.picture, [...parts.before, ...shared]), after: cover(after.picture, [...parts.after, ...shared]) };
}
