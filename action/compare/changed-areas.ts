import { changesIn, type Change } from './line-diff.ts';
import { looksAlike, onlyShifted, tooFaintToSee } from './harmless-differences.ts';
import { backgroundOf, columnsWhere, crop, isInk, outline, rowAt, rowDifference, rowsOf, type Box, type Picture } from './pixels.ts';

const JOIN_WITHIN = 40;
const CONTEXT = 48;
const MARGIN = 5;
const LEAST_WIDTH = 440;
const TALLEST = 800;
const WORD_GAP = 4;
const LONGEST_REACH = 80;
const COLOURS = { before: [207, 34, 46], after: [31, 136, 61] };

type Side = 'before' | 'after';
type Pictures = Record<Side, Picture>;

interface Place extends Change {
  left: number;
  right: number;
  blank: boolean;
}

type Row = [row: Buffer, other: (at: number) => number | undefined];

function changedRows({ before, after }: Pictures, { before: old, after: now }: Change): Row[] {
  const pairs = Math.min(old.to - old.from, now.to - now.from);
  const alone = (picture: Picture, { from, to }: Change[Side]): Row[] => Array.from({ length: to - from - pairs }, (_, i) => {
    const row = rowAt(picture, from + pairs + i);
    return [row, backgroundOf(row)];
  });
  const paired = Array.from({ length: pairs }, (_, i): Row => {
    const other = rowAt(after, now.from + i);
    return [rowAt(before, old.from + i), (at) => other[at]];
  });
  return [...paired, ...alone(before, old), ...alone(after, now)];
}

function columnsOf(pictures: Pictures, change: Change): Place {
  let [left, right] = [Infinity, 0];
  for (const [row, other] of changedRows(pictures, change)) {
    const columns = columnsWhere(row, other);
    if (columns) [left, right] = [Math.min(left, columns[0]), Math.max(right, columns[1] + 1)];
  }
  return right === 0 ? { ...change, left: 0, right: pictures.after.width, blank: true } : { ...change, left, right, blank: false };
}

const sizeOf = (pictures: Pictures, places: Place[]): number =>
  places.reduce((sum, place) => changedRows(pictures, place).reduce((all, [row, other]) => all + rowDifference(row, other, [place.left, place.right]), sum), 0);

function edgeOfWord(picture: Picture, { from, to }: Change[Side], start: number, step: 1 | -1): number {
  const inked = (x: number): boolean => {
    for (let y = from; y < to; y += 1) if (isInk(rowAt(picture, y), x)) return true;
    return false;
  };
  let gap = 0;
  for (let x = start; Math.abs(x - start) < LONGEST_REACH && x >= 0 && x < picture.width; x += step) {
    gap = inked(x) ? 0 : gap + 1;
    if (gap === WORD_GAP) return x - step * (WORD_GAP - 1);
  }
  return start;
}

function wholeWords({ before, after }: Pictures, place: Place): Place {
  const edges = (start: number, step: 1 | -1): number[] => [edgeOfWord(before, place.before, start, step), edgeOfWord(after, place.after, start, step)];
  return { ...place, left: Math.min(...edges(place.left, -1)), right: Math.max(...edges(place.right, 1)) };
}

function pieces({ before, after }: Change): Change[] {
  const count = Math.ceil(Math.max(before.to - before.from, after.to - after.from) / TALLEST);
  const part = ({ from, to }: Change[Side], i: number): Change[Side] => ({ from: Math.min(to, from + i * TALLEST), to: Math.min(to, from + (i + 1) * TALLEST) });
  return Array.from({ length: count }, (_, i) => ({ before: part(before, i), after: part(after, i) }));
}

function belongs(place: Place, group: Place[], side: Side): boolean {
  const [first, last] = [group[0], group.at(-1)];
  if (!first || !last) return false;
  return place[side].from - last[side].to < JOIN_WITHIN && place[side].to - first[side].from < TALLEST;
}

function nearby(places: Place[]): Place[][] {
  const groups: Place[][] = [];
  for (const place of places) {
    const group = groups.at(-1) ?? [];
    if (belongs(place, group, 'before') && belongs(place, group, 'after')) group.push(place);
    else groups.push([place]);
  }
  return groups;
}

function windowOn({ width, height }: Picture, side: Side, places: Place[]): Box {
  const left = Math.min(...places.map((place) => place.left)) - CONTEXT;
  const right = Math.max(...places.map((place) => place.right)) + CONTEXT;
  const wide = Math.min(width, Math.max(LEAST_WIDTH, right - left));
  const start = Math.round(Math.min(width - wide, Math.max(0, (left + right - wide) / 2)));
  return {
    left: start,
    top: Math.max(0, (places[0]?.[side].from ?? 0) - CONTEXT),
    right: start + wide,
    bottom: Math.min(height, (places.at(-1)?.[side].to ?? height) + CONTEXT),
  };
}

function around(place: Place, side: Side): Box {
  const { from, to } = place[side];
  const margin = from === to ? 1 : MARGIN;
  return { left: place.left - MARGIN, top: from - margin, right: place.right + MARGIN, bottom: to + margin };
}

const touch = (a: Box, b: Box): boolean => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;

const joined = (boxes: Box[]): Box => ({
  left: Math.min(...boxes.map(({ left }) => left)),
  top: Math.min(...boxes.map(({ top }) => top)),
  right: Math.max(...boxes.map(({ right }) => right)),
  bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
});

function apart(boxes: Box[]): Box[] {
  let found: Box[] = [];
  for (const box of boxes) {
    let whole = box;
    for (let near = found.filter((one) => touch(one, whole)); near.length > 0; near = found.filter((one) => touch(one, whole))) {
      found = found.filter((one) => !near.includes(one));
      whole = joined([whole, ...near]);
    }
    found.push(whole);
  }
  return found;
}

function closeUp(picture: Picture, side: Side, places: Place[]): Picture {
  const view = windowOn(picture, side, places);
  const cut = crop(picture, view);
  for (const { left, top, right, bottom } of apart(places.map((place) => around(place, side)))) {
    outline(cut, { left: left - view.left, top: top - view.top, right: right - view.left, bottom: bottom - view.top }, COLOURS[side]);
  }
  return cut;
}

function isFaint({ before, after }: Pictures, { before: old, after: now }: Place): boolean {
  const rows = old.to - old.from;
  return rows === now.to - now.from && tooFaintToSee(Array.from({ length: rows }, (_, i) => [rowAt(before, old.from + i), rowAt(after, now.from + i)] as const));
}

const shorterPage = ({ before, after }: Pictures, place: Place): boolean => place.blank && place.before.to === before.height && place.after.to === after.height;

function mostTelling(groups: Place[][], pictures: Pictures): Place[][] {
  const sized = groups.map((places) => ({ places, size: sizeOf(pictures, places) })).toSorted((a, b) => b.size - a.size).map(({ places }) => places);
  const [largest, top] = [sized[0], groups[0]];
  return [...new Set([largest, top, ...sized])].filter((places) => places !== undefined);
}

export function spotsIn(pictures: Pictures): Pictures[] {
  if (looksAlike(pictures)) return [];
  const changes = changesIn(rowsOf(pictures.before), rowsOf(pictures.after)).flatMap(pieces).map((change) => columnsOf(pictures, change));
  const real = changes.filter((place) => !shorterPage(pictures, place) && !isFaint(pictures, place) && !onlyShifted(pictures, place));
  const seen = changes.filter((place) => !isFaint(pictures, place));
  return mostTelling(nearby((real.length > 0 ? real : seen.length > 0 ? seen : changes).map((place) => wholeWords(pictures, place))), pictures)
    .map((places) => ({ before: closeUp(pictures.before, 'before', places), after: closeUp(pictures.after, 'after', places) }));
}
