import type { Box } from '../compare/pixels.ts';
import type { Text } from '../compare/moving-parts.ts';
import { marksOf, type Changed, type Marks, type Side, type Sides } from './marks.ts';
import { FPS } from './screencast.ts';

const LEAST_WIDTH = 440;
const AROUND = 48;
const SHAPE = 0.69;
const FIRST_LOOK = 0.6;
const STROKE = 0.28;
const STROKES = 1.4;
const READS = 1.6;
const HOLDS = 2.6;
const INSERTED = { tallest: 2, higher: 4 };
const ROOMS = [4, 2, 0];
const UPWARDS = Array.from({ length: 29 }, (_, by) => by);
const EITHER_WAY = Array.from({ length: 41 }, (_, by) => [by, -by]).flat();
const OTHER_HEIGHTS = [0, -2, 2, -4, 4, -6, 6, -8, 8, -10, 10, -12, 12, -14, 14, -16, 16];

export interface Slice {
  top: number;
  height: number;
  png: Buffer;
}

export interface Look {
  sharp: Slice[];
  words: Text[];
}

export interface Place extends Sides<Look> {
  changed: Sides<Changed[]>;
  others?: Sides<Changed[]>[];
}

export type Mark = Box & { kind: Marks['kind'] };

interface Part {
  tops: Sides<number>;
  drawn: Sides<number>;
  strokes: Sides<number>;
}

export interface Scene {
  width: number;
  height: number;
  left: number;
  marks: Sides<Mark[]>;
  parts: Part[];
}

export const SIDES = ['before', 'after'] as const;
const sizeOf = (slices: Slice[]): number => slices.reduce((sum, { height }) => sum + height, 0);
const inOrder = (marks: Mark[]): Mark[] => marks.toSorted((a, b) => (a.top + a.bottom - b.top - b.bottom) / 2);
const topOf = (boxes: Box[]): number => Math.min(...boxes.map(({ top }) => top));
const bottomOf = (boxes: Box[]): number => Math.max(...boxes.map(({ bottom }) => bottom));

function sideways(boxes: Box[], whole: number): { left: number; width: number } {
  const [left, right] = [Math.min(...boxes.map((box) => box.left)) - AROUND, Math.max(...boxes.map((box) => box.right)) + AROUND];
  const width = 2 * Math.round(Math.min(whole, Math.max(LEAST_WIDTH, right - left)) / 2);
  return { width, left: Math.round(Math.max(0, Math.min(whole - width, (left + right - width) / 2))) };
}

const isCut = (words: Text[], y: number, room = 0): boolean => words.some(({ top, bottom }) => top - room < y && bottom + room > y);

const firstRow = (areas: Box[]): number => topOf(areas) - (bottomOf(areas) - topOf(areas) <= INSERTED.tallest ? INSERTED.higher : 0);

function betweenLines(words: Sides<Text[]>, at: Sides<number>, sides: readonly Side[], height: number): number | undefined {
  const cutBy = (by: number, room: number): boolean => sides.some((side) => isCut(words[side], at[side] - by, room));
  const cutBelowBy = (by: number): boolean => sides.some((side) => isCut(words[side], at[side] - by + height));
  const whole = ROOMS.map((room) => EITHER_WAY.find((by) => !cutBy(by, room) && !cutBelowBy(by)));
  const fromTop = ROOMS.map((room) => UPWARDS.find((by) => !cutBy(by, room)));
  return [...whole, ...fromTop].find((by) => by !== undefined);
}

function partsOf({ changed, before, after }: Place, marks: Scene['marks'], height: number): Part[] {
  const tall = Math.max(...SIDES.map((side) => bottomOf(changed[side]) - topOf(changed[side])));
  const above = Math.max(AROUND, (height - tall) / 2);
  const step = height - 2 * AROUND;
  const words = { before: before.words, after: after.words };
  const startOf = (side: Side, part: number): number => {
    const further = Math.min(part * step, Math.max(0, above + bottomOf(changed[side]) - topOf(changed[side]) + AROUND - height));
    return Math.round(firstRow(changed[side]) - above + further);
  };
  const inPage = (sharp: Slice[], top: number): number => Math.max(0, Math.min(sizeOf(sharp) - height, top));
  const parts: Part[] = [];
  const shown = { before: 0, after: 0 };
  for (let part = 0; part < Math.max(1, Math.ceil(tall / step)); part += 1) {
    const starts = { before: startOf('before', part), after: startOf('after', part) };
    const moves = SIDES.filter((side) => part === 0 || starts[side] !== startOf(side, part - 1));
    const together = betweenLines(words, starts, moves, height);
    const topOn = (side: Side, { sharp }: Look): number => inPage(sharp, starts[side] - (together ?? betweenLines(words, starts, [side], height) ?? 0));
    const last = parts.at(-1)?.tops;
    const tops = { before: last && !moves.includes('before') ? last.before : topOn('before', before), after: last && !moves.includes('after') ? last.after : topOn('after', after) };
    const drawnBy = (side: Side): number => Math.max(shown[side], marks[side].filter((mark) => (mark.top + mark.bottom) / 2 < tops[side] + height).length);
    const strokes = { before: drawnBy('before') - shown.before, after: drawnBy('after') - shown.after };
    parts.push({ tops, strokes, drawn: { ...shown } });
    for (const side of SIDES) shown[side] += strokes[side];
  }
  return parts;
}

function marksIn({ before, after }: Place, changed: Place['changed']): Scene['marks'] {
  const found = marksOf({ before: before.words, after: after.words }, changed);
  const on = (side: Side): Mark[] => found[side].flatMap(({ kind, boxes }) => boxes.map((box) => ({ ...box, kind })));
  return { before: inOrder(on('before')), after: inOrder(on('after')) };
}

function withOthersInView(place: Place, { parts, ...scene }: Scene): Scene {
  const others = (place.others ?? []).map((changed) => marksIn(place, changed));
  const inWindow = (side: Side, { top, bottom, left, right }: Mark): boolean =>
    right > scene.left && left < scene.left + scene.width && parts.some(({ tops }) => bottom > tops[side] && top < tops[side] + scene.height);
  const inView = (side: Side): Mark[] => others.flatMap((marks) => marks[side]).filter((mark) => inWindow(side, mark));
  const marks = { before: inOrder([...scene.marks.before, ...inView('before')]), after: inOrder([...scene.marks.after, ...inView('after')]) };
  return { ...scene, marks, parts: partsOf(place, marks, scene.height) };
}

export function sceneOf(place: Place, pageWidth: number): Scene {
  const { changed } = place;
  const marks = marksIn(place, changed);
  const marked = [...marks.before, ...marks.after];
  const { left, width } = sideways(marked.length > 0 ? marked : [...changed.before, ...changed.after], pageWidth);
  const least = 2 * Math.round((width * SHAPE) / 2);
  const scenes = OTHER_HEIGHTS.map((by): Scene => ({ width, height: least + by, left, marks, parts: partsOf(place, marks, least + by) }));
  const cuts = ({ height, parts }: Scene): number => parts.flatMap(({ tops }) => SIDES.filter((side) => isCut(place[side].words, tops[side] + height))).length;
  return withOthersInView(place, scenes.reduce((best, scene) => (cuts(scene) < cuts(best) ? scene : best)));
}

export interface Moment {
  part: number;
  tops: Sides<number>;
  drawn: Sides<number>;
}

const strokeTime = (count: number): number => Math.min(STROKES, STROKE * count);
const share = (at: number, lasts: number): number => (lasts === 0 ? 1 : Math.min(1, Math.max(0, at / lasts)));

export function momentsOf({ parts }: Scene): Moment[] {
  return parts.flatMap(({ tops, drawn, strokes }, i) => {
    const [goes, comes] = [strokeTime(strokes.before), strokeTime(strokes.after)];
    const lasts = FIRST_LOOK + goes + comes + (i === parts.length - 1 ? HOLDS : READS);
    return Array.from({ length: Math.ceil(lasts * FPS) }, (_, frame) => {
      const at = frame / FPS;
      return {
        part: i,
        tops,
        drawn: { before: drawn.before + strokes.before * share(at - FIRST_LOOK, goes), after: drawn.after + strokes.after * share(at - FIRST_LOOK - goes, comes) },
      };
    });
  });
}
