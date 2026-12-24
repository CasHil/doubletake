import type { TextFile } from './card.ts';

type Line = TextFile['lines'][number];
type Side = 'removed' | 'added';

interface Piece {
  text: string;
  changed: boolean;
}

export interface MarkedLine {
  kind: Line['kind'];
  pieces: Piece[];
}

const MOST_WORDS = 1500;
const LEAST_SHARED = 0.5;
const SPACE = /^\s+$/;

const wordsOf = (lines: Line[]): string[] => lines.map(({ text }) => text).join('\n').match(/\s+|[\p{L}\p{N}_'’]+|./gu) ?? [];
const same = (a = '', b = ''): boolean => a === b || (SPACE.test(a) && SPACE.test(b));

function sharedCounts(before: string[], after: string[]): Uint16Array[] {
  const counts = Array.from({ length: before.length + 1 }, () => new Uint16Array(after.length + 1));
  for (let i = before.length - 1; i >= 0; i -= 1) {
    const [row = new Uint16Array(), below = new Uint16Array()] = [counts[i], counts[i + 1]];
    for (let j = after.length - 1; j >= 0; j -= 1) row[j] = same(before[i], after[j]) ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
  }
  return counts;
}

function step(kept: boolean, below = -1, right = -1): [old: number, now: number] {
  if (kept) return [1, 1];
  return below >= right ? [1, 0] : [0, 1];
}

function compare(before: string[], after: string[]): Record<Side, Piece[]> {
  const counts = sharedCounts(before, after);
  const found: Record<Side, Piece[]> = { removed: [], added: [] };
  let [i, j] = [0, 0];
  while (i < before.length || j < after.length) {
    const kept = same(before[i], after[j]);
    const [old, now] = step(kept, counts[i + 1]?.[j], counts[i]?.[j + 1]);
    found.removed.push(...before.slice(i, i + old).map((text) => ({ text, changed: !kept })));
    found.added.push(...after.slice(j, j + now).map((text) => ({ text, changed: !kept })));
    i += old;
    j += now;
  }
  return found;
}

function joined(pieces: Piece[]): Piece[] {
  const whole: Piece[] = [];
  for (const [i, { text, changed }] of pieces.entries()) {
    const between = SPACE.test(text) && pieces[i - 1]?.changed === true && pieces[i + 1]?.changed === true;
    const last = whole.at(-1);
    if (last?.changed === (changed || between)) last.text += text;
    else whole.push({ text, changed: changed || between });
  }
  return whole;
}

function inLines(kind: Side, pieces: Piece[]): MarkedLine[] {
  const lines: MarkedLine[] = [{ kind, pieces: [] }];
  for (const { text, changed } of joined(pieces)) {
    for (const [i, part] of text.split('\n').entries()) {
      if (i > 0) lines.push({ kind, pieces: [] });
      if (part) lines.at(-1)?.pieces.push({ text: part, changed });
    }
  }
  return lines;
}

const plain = (lines: Line[]): MarkedLine[] => lines.map(({ kind, text }) => ({ kind, pieces: [{ text, changed: false }] }));

function sharedPart({ removed, added }: Record<Side, Piece[]>): number {
  const [old, now] = [removed, added].map((pieces) => pieces.filter(({ text }) => !SPACE.test(text)));
  return (old?.filter(({ changed }) => !changed).length ?? 0) / Math.max(old?.length ?? 0, now?.length ?? 0, 1);
}

function markedPair(removed: Line[], added: Line[]): MarkedLine[] {
  const [before, after] = [wordsOf(removed), wordsOf(added)];
  if (Math.max(before.length, after.length) > MOST_WORDS) return [...plain(removed), ...plain(added)];
  const pieces = compare(before, after);
  if (sharedPart(pieces) < LEAST_SHARED) return [...plain(removed), ...plain(added)];
  return [...inLines('removed', pieces.removed), ...inLines('added', pieces.added)];
}

function runsOf(lines: Line[]): Line[][] {
  const runs: Line[][] = [];
  for (const line of lines) {
    const last = runs.at(-1);
    if (last?.[0]?.kind === line.kind) last.push(line);
    else runs.push([line]);
  }
  return runs;
}

export function marked(lines: Line[]): MarkedLine[] {
  const runs = runsOf(lines);
  const pairs = (i: number): boolean => runs[i]?.[0]?.kind === 'removed' && runs[i + 1]?.[0]?.kind === 'added';
  return runs.flatMap((run, i) => {
    if (pairs(i)) return markedPair(run, runs[i + 1] ?? []);
    return pairs(i - 1) ? [] : plain(run);
  });
}
