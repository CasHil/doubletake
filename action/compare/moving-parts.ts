import { BYTES, joinTouching, rowAt, touch, type Box, type Picture } from './pixels.ts';

const TILE = 12;
const MOST_OF_PAGE = 0.1;
const GREY = Buffer.from([208, 215, 222]);

function differingTiles(one: Picture, other: Picture): Box[] {
  const tiles = new Map<string, Box>();
  for (let y = 0; y < one.height; y += 1) {
    const [a, b] = [rowAt(one, y), rowAt(other, y)];
    if (a.equals(b)) continue;
    const top = y - (y % TILE);
    for (let left = 0; left < one.width; left += TILE) {
      const right = Math.min(one.width, left + TILE);
      if (a.compare(b, left * BYTES, right * BYTES, left * BYTES, right * BYTES) !== 0) tiles.set(`${left} ${top}`, { left, top, right, bottom: Math.min(one.height, top + TILE) });
    }
  }
  return [...tiles.values()];
}

const areaOf = (boxes: Box[]): number => boxes.reduce((sum, { left, top, right, bottom }) => sum + (right - left) * (bottom - top), 0);

const sameSize = (one: Picture, other: Picture): boolean => one.width === other.width && one.height === other.height;

export function movingParts(one: Picture, other: Picture, texts: Box[]): Box[] | null {
  if (!sameSize(one, other)) return null;
  const tiles = joinTouching(differingTiles(one, other));
  const lines = texts.filter((text) => tiles.some((tile) => touch(tile, text)));
  const parts = joinTouching([...tiles, ...lines]);
  return areaOf(parts) > MOST_OF_PAGE * one.width * one.height ? null : parts;
}

function cover(picture: Picture, parts: Box[]): Picture {
  const pixels = Buffer.from(picture.pixels);
  for (const { left, top, right, bottom } of parts) {
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(picture.height, Math.ceil(bottom)); y += 1) {
      const row = y * picture.width;
      pixels.fill(GREY, (row + Math.max(0, Math.floor(left))) * BYTES, (row + Math.min(picture.width, Math.ceil(right))) * BYTES);
    }
  }
  return { ...picture, pixels };
}

type Sides<T> = Record<'before' | 'after', T>;

export function coverBoth(pictures: Sides<Picture>, parts: Sides<Box[]>): Sides<Picture> {
  const { before, after } = pictures;
  const shared = sameSize(before, after) ? joinTouching([...parts.before, ...parts.after]) : null;
  return { before: cover(before, shared ?? parts.before), after: cover(after, shared ?? parts.after) };
}
