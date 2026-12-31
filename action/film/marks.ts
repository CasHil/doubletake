import { joinTouching, type Box } from '../compare/pixels.ts';
import type { Text } from '../compare/moving-parts.ts';

const LINES_AROUND = 60;
const THIN = 2;
const ONE_RING = 12;
const SHORT_WORD = /^\p{L}{1,3}$/u;

export type Changed = Box & { empty: boolean };
export type Side = 'before' | 'after';
export type Sides<T> = Record<Side, T>;

export interface Marks {
  kind: 'words' | 'ring';
  boxes: Box[];
}

const holdsMiddle = (area: Box, { left, top, right, bottom }: Box): boolean => {
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];
  return x >= area.left && x <= area.right && y >= area.top && y <= area.bottom;
};

const wordsIn = (words: Text[], areas: Box[]): Text[] => words.filter((word) => areas.some((area) => holdsMiddle(area, word)));

function commonAfter(one: string[], other: string[]): number[][] {
  const common = Array.from({ length: one.length + 1 }, () => Array.from({ length: other.length + 1 }, () => 0));
  for (let i = one.length - 1; i >= 0; i -= 1) {
    for (let j = other.length - 1; j >= 0; j -= 1) {
      const [row = [], next = []] = [common[i], common[i + 1]];
      row[j] = one[i] === other[j] ? (next[j + 1] ?? 0) + 1 : Math.max(next[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  return common;
}

export function onlyIn(one: string[], other: string[], onTie: Side = 'before'): Set<number> {
  const common = commonAfter(one, other);
  const alone = new Set<number>();
  const gainsBySkipping = (there: number, here: number): boolean => there > here || (there === here && onTie === 'after');
  let [i, j] = [0, 0];
  while (i < one.length) {
    if (one[i] === other[j]) [i, j] = [i + 1, j + 1];
    else if (j < other.length && gainsBySkipping(common[i]?.[j + 1] ?? 0, common[i + 1]?.[j] ?? 0)) j += 1;
    else {
      alone.add(i);
      i += 1;
    }
  }
  return alone;
}

function withShortWordsBetween(words: string[], alone: Set<number>): Set<number> {
  return new Set(words.flatMap((word, i) => (alone.has(i) || (SHORT_WORD.test(word) && alone.has(i - 1) && alone.has(i + 1)) ? [i] : [])));
}

const onOneLine = (a: Box, b: Box): boolean => Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < Math.min(a.bottom - a.top, b.bottom - b.top) / 2 && b.left >= a.left;

function linesOf(words: Text[], marked: Set<number>): Box[] {
  const lines: Box[] = [];
  for (const i of marked) {
    const [word, last] = [words[i], lines.at(-1)];
    if (!word) continue;
    if (last && marked.has(i - 1) && onOneLine(last, word)) Object.assign(last, { top: Math.min(last.top, word.top), right: Math.max(last.right, word.right), bottom: Math.max(last.bottom, word.bottom) });
    else lines.push({ left: word.left, top: word.top, right: word.right, bottom: word.bottom });
  }
  return lines;
}

function wordsNear(words: Text[], areas: Box[]): Text[] {
  return wordsIn(words, areas.map(({ top, bottom }) => ({ left: -Infinity, right: Infinity, top: top - LINES_AROUND, bottom: bottom + LINES_AROUND })));
}

const grown = ({ left, top, right, bottom }: Box, by: number): Box => ({ left: left - by, top: top - by, right: right + by, bottom: bottom + by });

const ringsAround = (areas: Box[]): Box[] => joinTouching(areas.map((area) => grown(area, ONE_RING))).map((ring) => grown(ring, -ONE_RING));

export function marksOf(words: Sides<Text[]>, changed: Sides<Changed[]>): Sides<Marks[]> {
  const near = { before: wordsIn(words.before, changed.before), after: wordsIn(words.after, changed.after) };
  const linesOn = (side: Side, other: Side): Box[] => {
    const known = wordsNear(words[other], changed[other]).map(({ text }) => text);
    const own = near[side].map(({ text }) => text);
    return linesOf(near[side], withShortWordsBetween(own, onlyIn(own, known, side)));
  };
  const lines = { before: linesOn('before', 'after'), after: linesOn('after', 'before') };
  const textChanged = lines.before.length + lines.after.length > 0;
  const marksOn = (side: Side): Marks[] => {
    const rings = changed[side].filter((area) => !area.empty && area.bottom - area.top > THIN && (!textChanged || wordsIn(near[side], [area]).length === 0));
    return [{ kind: 'words' as const, boxes: lines[side] }, { kind: 'ring' as const, boxes: ringsAround(rings) }].filter(({ boxes }) => boxes.length > 0);
  };
  return { before: marksOn('before'), after: marksOn('after') };
}
