export interface Moment {
  start: number;
  aim: number;
  arrival: number;
  cue: number;
  answer: number | null;
  isOnItself?: boolean;
  end: number;
  stopped: boolean;
  looks: boolean;
}

export interface Side {
  first: number;
  moments: Moment[];
  times: number[];
}

export type ClipTime = (filmedAt: number) => number;

const LONGEST_STILL = 1;
const LONGEST_UNANSWERED = 0.4;

export interface Pace {
  toRead: number;
  toLook: number;
}

const WITH_CAPTIONS: Pace = { toRead: 1.2, toLook: 2 };

interface Part {
  from: number;
  to: number;
  stopped: boolean;
  least: number;
  longestStill: number;
  slower: 'waits at the end' | 'moves slower';
}

interface Stretch {
  from: number;
  length: number;
}

interface Knot {
  filmed: number;
  clip: number;
}

interface Together {
  answered: boolean;
  looks: boolean;
}

const total = (stretches: Stretch[]): number => stretches.reduce((sum, { length }) => sum + length, 0);

function togetherAt(n: number, sides: Side[]): Together {
  const going = sides.flatMap(({ moments }) => moments.slice(n, n + 1)).filter(({ stopped }) => !stopped);
  const answered = going.every(({ answer }) => answer !== null);
  return { answered, looks: answered || going.some(({ looks, answer, isOnItself }) => looks || (answer !== null && !isOnItself)) };
}

function partsOfStep({ start, aim, arrival, cue, answer, end, stopped }: Moment, { answered, looks }: Together, { toRead, toLook }: Pace): Part[] {
  const waits = { stopped, least: 0, longestStill: LONGEST_STILL, slower: 'waits at the end' } as const;
  if (stopped) return [{ ...waits, from: start, to: end, least: toRead }, ...[end, end].map((at) => ({ ...waits, from: at, to: at }))];
  const shown = answered && answer !== null ? answer : cue;
  return [
    { ...waits, from: start, to: aim, least: toRead },
    { ...waits, from: aim, to: arrival, slower: 'moves slower' },
    { ...waits, from: arrival, to: cue },
    { ...waits, from: cue, to: shown, longestStill: LONGEST_UNANSWERED },
    { ...waits, from: shown, to: end, least: looks ? toLook : 0 },
  ];
}

function partsOf({ first, moments }: Side, sides: Side[], pace: Pace): Part[] {
  const opening: Part = { from: first, to: moments[0]?.start ?? first, stopped: false, least: 0, longestStill: LONGEST_STILL, slower: 'waits at the end' };
  return [opening, ...moments.flatMap((moment, n) => partsOfStep(moment, togetherAt(n, sides), pace))];
}

function stretchesOf(times: number[], { from, to, longestStill }: Part): Stretch[] {
  const edges = [from, ...times.filter((time) => time > from && time < to).toSorted((a, b) => a - b), to];
  return edges.slice(1).map((edge, i) => {
    const start = edges[i] ?? from;
    return { from: start, length: Math.min(longestStill, edge - start) };
  });
}

function fitted(stretches: Stretch[], length: number, { slower }: Part): Stretch[] {
  const now = total(stretches);
  if (now > length || (slower === 'moves slower' && now > 0)) return stretches.map((stretch) => ({ ...stretch, length: (stretch.length * length) / now }));
  return stretches.map((stretch, i) => (i === stretches.length - 1 ? { ...stretch, length: stretch.length + length - now } : stretch));
}

function lengthFor(played: { part: Part; stretches: Stretch[] }[]): number {
  const going = played.filter(({ part }) => !part.stopped);
  return Math.max(...(going.length > 0 ? going : played).flatMap(({ part, stretches }) => [part.least, total(stretches)]));
}

function clipTime(knots: Knot[]): ClipTime {
  return (filmed) => {
    const at = knots.findLastIndex((knot) => knot.filmed <= filmed);
    const [knot, next] = [knots[at], knots[at + 1]];
    if (!knot) return 0;
    if (!next || next.filmed === knot.filmed) return knot.clip + filmed - knot.filmed;
    return knot.clip + ((filmed - knot.filmed) * (next.clip - knot.clip)) / (next.filmed - knot.filmed);
  };
}

export function lineUp(sides: Side[], pace = WITH_CAPTIONS): ClipTime[] {
  const lanes = sides.map((side) => ({ side, parts: partsOf(side, sides, pace), knots: new Array<Knot>() }));
  let now = 0;
  for (let n = 0; n < Math.max(...lanes.map(({ parts }) => parts.length)); n++) {
    const played = lanes.flatMap(({ side, parts, knots }) => {
      const part = parts[n];
      return part ? [{ part, knots, stretches: stretchesOf(side.times, part) }] : [];
    });
    const length = lengthFor(played);
    for (const { part, knots, stretches } of played) {
      let clip = now;
      for (const stretch of fitted(stretches, length, part)) {
        knots.push({ filmed: stretch.from, clip });
        clip += stretch.length;
      }
      knots.push({ filmed: part.to, clip });
    }
    now += length;
  }
  return lanes.map(({ knots }) => clipTime(knots));
}
