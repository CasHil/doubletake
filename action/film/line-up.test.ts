import test from 'node:test';
import assert from 'node:assert/strict';
import { lineUp, type Moment, type Side } from './line-up.ts';

const step = (start: number, cue: number, end: number): Moment => ({ start, cue, end, stopped: false });
const stop = (start: number, cue: number): Moment => ({ start, cue, end: cue, stopped: true });
const side = (moments: Moment[], ...times: number[]): Side => ({ first: moments[0]?.start ?? 0, moments, times });

function inClip(sides: Side[]): (number | undefined)[][] {
  const clipTimes = lineUp(sides);
  return sides.map(({ moments }, i) => moments.flatMap(({ start, cue, end }) => [start, cue, end].map((at) => Math.round((clipTimes[i]?.(at) ?? -1) * 1000) / 1000)));
}

await test('steps start together and their clicks land together, whichever side is slower', () => {
  const before = side([step(10, 10.5, 11.5), step(11.5, 12.5, 13)]);
  const after = side([step(50, 50.8, 51), step(51, 51.4, 52.2)]);
  const [first, second] = inClip([before, after]);
  assert.deepEqual(first, [0, 0.8, 1.8, 1.8, 2.8, 3.6]);
  assert.deepEqual(second, first);
});

await test('the quicker side waits where its picture already stands still', () => {
  const quick = side([step(0, 1, 1)], 0.1, 0.2, 0.8, 0.9);
  const slow = side([step(0, 2, 2)], 1);
  const [clipTime] = lineUp([quick, slow]);
  assert.deepEqual([0.1, 0.2, 0.8, 0.9, 1].map((at) => Math.round((clipTime?.(at) ?? 0) * 10) / 10), [0.1, 0.2, 1.8, 1.9, 2]);
});

await test('nothing moves for at most a second, and what moves keeps its speed', () => {
  assert.deepEqual(inClip([side([step(0, 5, 6)], 4.5, 4.7)]), [[0, 1.5, 2.5]]);
});

await test('a side that stops says so when the other one does the step, and the other goes on', () => {
  const stopped = side([step(0, 0.5, 1), stop(1, 26)], 1.2, 1.4, 3);
  const going = side([step(0, 0.5, 1), step(1, 1.6, 2), step(2, 2.5, 3)]);
  const both = [[0, 0.5, 1, 1, 1.6, 1.6], [0, 0.5, 1, 1, 1.6, 2, 2, 2.5, 3]];
  assert.deepEqual(inClip([stopped, going]), both);
  assert.deepEqual(inClip([going, stopped]), both.toReversed());
});

await test('two sides that stop at the same step stop at the same moment', () => {
  assert.deepEqual(inClip([side([stop(0, 5)]), side([stop(0, 5)], 2)]), [[0, 2, 2], [0, 2, 2]]);
});

await test('what is filmed after the last step plays at its own speed', () => {
  const [clipTime] = lineUp([side([step(0, 0.5, 1)])]);
  assert.equal(clipTime?.(1.75), 1.75);
});

await test('a question before the first step takes as long on both sides', () => {
  const asked = { first: 0, moments: [step(1, 1.5, 2)], times: [0, 1] };
  assert.deepEqual(inClip([asked, side([step(0, 0.5, 1)])]), [[1, 1.5, 2], [1, 1.5, 2]]);
});
