interface Range {
  from: number;
  to: number;
}

export interface Change {
  before: Range;
  after: Range;
}

type Match = [before: number, after: number];

function onlyOnce(lines: string[]): Map<string, number> {
  const at = new Map<string, number>();
  const repeated = new Set<string>();
  for (const [i, line] of lines.entries()) {
    if (at.has(line)) repeated.add(line);
    at.set(line, i);
  }
  for (const line of repeated) at.delete(line);
  return at;
}

function longestRising(matches: Match[]): Match[] {
  const ends: Match[] = [];
  const previous = new Map<Match, Match | undefined>();
  for (const match of matches) {
    const at = ends.findLastIndex(([, after]) => after < match[1]) + 1;
    previous.set(match, ends[at - 1]);
    ends[at] = match;
  }
  const chain: Match[] = [];
  for (let match = ends.at(-1); match; match = previous.get(match)) chain.push(match);
  return chain.toReversed();
}

function anchors(before: string[], after: string[]): Match[] {
  const [old, now] = [onlyOnce(before), onlyOnce(after)];
  return longestRising([...old].flatMap(([line, i]): Match[] => {
    const j = now.get(line);
    return j === undefined ? [] : [[i, j]];
  }));
}

function lineByLine(before: string[], after: string[], { before: old, after: now }: Change): Change[] {
  const found: Change[] = [];
  for (let i = 0; i < old.to - old.from; i += 1) {
    const [a, b] = [old.from + i, now.from + i];
    const last = found.at(-1);
    if (before[a] === after[b]) continue;
    if (last?.before.to === a) Object.assign(last, { before: { from: last.before.from, to: a + 1 }, after: { from: last.after.from, to: b + 1 } });
    else found.push({ before: { from: a, to: a + 1 }, after: { from: b, to: b + 1 } });
  }
  return found;
}

function between(before: string[], after: string[], [i, j]: Match, [a, b]: Match): Change[] {
  const same = (x: number, y: number): boolean => before[x] === after[y];
  let [from, start, to, end] = [i, j, a, b];
  while (from < to && start < end && same(from, start)) [from, start] = [from + 1, start + 1];
  while (to > from && end > start && same(to - 1, end - 1)) [to, end] = [to - 1, end - 1];
  if (from === to && start === end) return [];
  const change = { before: { from, to }, after: { from: start, to: end } };
  return to - from === end - start ? lineByLine(before, after, change) : [change];
}

export function changesIn(before: string[], after: string[]): Change[] {
  let at: Match = [0, 0];
  return [...anchors(before, after), [before.length, after.length] satisfies Match].flatMap((next) => {
    const found = between(before, after, at, next);
    at = [next[0] + 1, next[1] + 1];
    return found;
  });
}
