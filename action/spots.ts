import { changesIn, type Change } from './align.ts';
import { backgroundOf, columnsWhere, crop, outline, rowAt, rowsOf, type Box, type Picture } from './picture.ts';

const JOIN_WITHIN = 40;
const CONTEXT = 48;
const MARGIN = 5;
const LEAST_WIDTH = 440;
const TALLEST = 800;
const COLOURS = { before: [207, 34, 46], after: [31, 136, 61] };

type Side = 'before' | 'after';
type Pictures = Record<Side, Picture>;

interface Place extends Change {
  left: number;
  right: number;
}

function columnsOf({ before, after }: Pictures, change: Change): Place {
  const [old, now] = [change.before, change.after];
  let [left, right] = [Infinity, 0];
  const include = (columns: [number, number] | null): void => {
    if (columns) [left, right] = [Math.min(left, columns[0]), Math.max(right, columns[1] + 1)];
  };
  const pairs = Math.min(old.to - old.from, now.to - now.from);
  for (let i = 0; i < pairs; i += 1) {
    const other = rowAt(after, now.from + i);
    include(columnsWhere(rowAt(before, old.from + i), (at) => other[at]));
  }
  for (const [picture, { from, to }] of [[before, old], [after, now]] as const) {
    for (let y = from + pairs; y < to; y += 1) include(columnsWhere(rowAt(picture, y), backgroundOf(rowAt(picture, y))));
  }
  return right === 0 ? { ...change, left: 0, right: after.width } : { ...change, left, right };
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

function closeUp(picture: Picture, side: Side, places: Place[]): Picture {
  const view = windowOn(picture, side, places);
  const cut = crop(picture, view);
  for (const place of places) {
    const { from, to } = place[side];
    const around = from === to ? 1 : MARGIN;
    outline(cut, { left: place.left - view.left - MARGIN, top: from - view.top - around, right: place.right - view.left + MARGIN, bottom: to - view.top + around }, COLOURS[side]);
  }
  return cut;
}

export function spotsIn(pictures: Pictures): Pictures[] {
  const changes = changesIn(rowsOf(pictures.before), rowsOf(pictures.after)).flatMap(pieces);
  return nearby(changes.map((change) => columnsOf(pictures, change)))
    .map((places) => ({ before: closeUp(pictures.before, 'before', places), after: closeUp(pictures.after, 'after', places) }));
}
