export interface Moment {
  start: number;
  cue: number;
  end: number;
  stopped: boolean;
}

export interface Side {
  first: number;
  moments: Moment[];
  times: number[];
}

export type ClipTime = (filmedAt: number) => number;

const LONGEST_STILL = 1;

interface Part {
  from: number;
  to: number;
  stopped: boolean;
}

interface Stretch {
  from: number;
  length: number;
}

interface Knot {
  filmed: number;
  clip: number;
}

const total = (stretches: Stretch[]): number => stretches.reduce((sum, { length }) => sum + length, 0);

function partsOf({ first, moments }: Side): Part[] {
  const opening = { from: first, to: moments[0]?.start ?? first, stopped: false };
  return [opening, ...moments.flatMap(({ start, cue, end, stopped }) => [
    { from: start, to: cue, stopped },
    ...(stopped ? [] : [{ from: cue, to: end, stopped }]),
  ])];
}

function stretchesOf(times: number[], { from, to }: Part): Stretch[] {
  const edges = [from, ...times.filter((time) => time > from && time < to).toSorted((a, b) => a - b), to];
  return edges.slice(1).map((edge, i) => {
    const start = edges[i] ?? from;
    return { from: start, length: Math.min(LONGEST_STILL, edge - start) };
  });
}

function fitted(stretches: Stretch[], length: number): Stretch[] {
  const now = total(stretches);
  if (now > length) return stretches.map((stretch) => ({ ...stretch, length: (stretch.length * length) / now }));
  const longest = Math.max(...stretches.map((stretch) => stretch.length));
  const at = stretches.findIndex((stretch) => stretch.length === longest);
  return stretches.map((stretch, i) => (i === at ? { ...stretch, length: stretch.length + length - now } : stretch));
}

function lengthFor(played: { part: Part; stretches: Stretch[] }[]): number {
  const going = played.filter(({ part }) => !part.stopped);
  return Math.max(...(going.length > 0 ? going : played).map(({ stretches }) => total(stretches)));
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

export function lineUp(sides: Side[]): ClipTime[] {
  const lanes = sides.map((side) => ({ side, parts: partsOf(side), knots: new Array<Knot>() }));
  let now = 0;
  for (let n = 0; n < Math.max(...lanes.map(({ parts }) => parts.length)); n++) {
    const played = lanes.flatMap(({ side, parts, knots }) => {
      const part = parts[n];
      return part ? [{ part, knots, stretches: stretchesOf(side.times, part) }] : [];
    });
    const length = lengthFor(played);
    for (const { part, knots, stretches } of played) {
      let clip = now;
      for (const stretch of fitted(stretches, length)) {
        knots.push({ filmed: stretch.from, clip });
        clip += stretch.length;
      }
      knots.push({ filmed: part.to, clip });
    }
    now += length;
  }
  return lanes.map(({ knots }) => clipTime(knots));
}
