import test from 'node:test';
import assert from 'node:assert/strict';
import { lineUp, type ClipTime, type Moment, type Side } from './line-up.ts';

const step = (start: number, cue: number, end: number, more: Partial<Moment> = {}): Moment => ({ start, aim: cue, arrival: cue, cue, answer: null, end, stopped: false, looks: false, ...more });
const stop = (start: number, end: number): Moment => step(start, end, end, { stopped: true });
const side = (moments: Moment[], ...times: number[]): Side => ({ first: moments[0]?.start ?? 0, moments, times });
const travelling = (aim: number, arrival: number): Side => side([step(0, arrival, arrival, { aim, arrival })], (aim + arrival) / 2);
const rounded = (seconds: number | undefined): number => Math.round((seconds ?? -1) * 1000) / 1000;

function inClip(sides: Side[]): (number | undefined)[][] {
  const clipTimes = lineUp(sides);
  return sides.map(({ moments }, i) => moments.flatMap(({ start, cue, end }) => [start, cue, end].map((at) => rounded(clipTimes[i]?.(at)))));
}

await test('steps start together and their clicks land together, whichever side is slower', () => {
  const before = side([step(10, 11.5, 12.5), step(12.5, 13.8, 14.3)], 11);
  const after = side([step(50, 51.4, 51.6), step(51.6, 53.2, 54)], 50.7, 52.4);
  const [first, second] = inClip([before, after]);
  assert.deepEqual(first, [0, 1.5, 2.5, 2.5, 4.1, 4.9]);
  assert.deepEqual(second, first);
});

await test('what a click does shows at the same moment, and stays long enough to look at', () => {
  const quick = side([step(0, 1.2, 1.9, { answer: 1.4 })], 1.4);
  const slow = side([step(0, 1.2, 3, { answer: 2.5 })], 1.5, 1.7, 2.5);
  const [first, second] = lineUp([quick, slow]);
  assert.deepEqual([rounded(first?.(1.4)), rounded(second?.(2.5))], [2.1, 2.1]);
  assert.deepEqual([rounded(first?.(1.9)), rounded(second?.(3))], [4.1, 4.1]);
});

await test('an answer on one side alone keeps its own moment after the click', () => {
  const [first] = lineUp([side([step(0, 1.2, 3, { answer: 2 })]), side([step(0, 1.2, 3)])]);
  const [, second] = lineUp([side([step(0, 1.2, 3)]), side([step(0, 1.2, 3, { answer: 2 })])]);
  const wait = (clipTime: ClipTime | undefined): number => (clipTime?.(2) ?? 0) - (clipTime?.(1.2) ?? 0);
  assert.ok(wait(first) > 0.8 && wait(second) > 0.8);
});

await test('two pointers travel together, however long each was filmed', () => {
  const [first, second] = lineUp([travelling(1, 1.4), travelling(0.5, 1.3)]);
  assert.deepEqual([1, 1.2, 1.4].map((at) => rounded(first?.(at))), [1.2, 1.6, 2]);
  assert.deepEqual([0.5, 0.9, 1.3].map((at) => rounded(second?.(at))), [1.2, 1.6, 2]);
});

await test('a caption stays long enough to read, and so does what a step looks at', () => {
  assert.deepEqual(inClip([side([step(0, 0.1, 0.6, { looks: true })])]), [[0, 1.2, 3.2]]);
});

await test('nothing moves for at most a second, and what moves keeps its speed', () => {
  assert.deepEqual(inClip([side([step(0, 5, 6)], 4.5, 4.7)]), [[0, 1.5, 2.5]]);
});

await test('a side that stops says so when the other one does the step, and the other goes on', () => {
  const stopped = side([step(0, 1.5, 2), stop(2, 26)], 1, 2.2, 2.4, 3);
  const going = side([step(0, 1.5, 2), step(2, 3.6, 4), step(4, 5.5, 6)], 1, 3, 5);
  const both = [[0, 1.5, 2, 2, 3.6, 3.6], [0, 1.5, 2, 2, 3.6, 4, 4, 5.5, 6]];
  assert.deepEqual(inClip([stopped, going]), both);
  assert.deepEqual(inClip([going, stopped]), both.toReversed());
});

await test('two sides that stop at the same step stop at the same moment', () => {
  assert.deepEqual(inClip([side([stop(0, 5)]), side([stop(0, 5)], 2)]), [[0, 2, 2], [0, 2, 2]]);
});

await test('what is filmed after the last step plays at its own speed', () => {
  const [clipTime] = lineUp([side([step(0, 1.5, 2)], 1)]);
  assert.equal(clipTime?.(2.75), 2.75);
});

await test('a question before the first step takes as long on both sides', () => {
  const asked = { first: 0, moments: [step(1, 2.5, 3)], times: [0, 1, 2] };
  assert.deepEqual(inClip([asked, side([step(0, 1.5, 2)], 1)]), [[1, 2.5, 3], [1, 2.5, 3]]);
});

await test('a caption stays long enough to read before a step that could not run', () => {
  assert.deepEqual(inClip([side([stop(0, 0.5)]), side([stop(0, 0.5)])]).map(([start, , end]) => Math.round(((end ?? 0) - (start ?? 0)) * 10) / 10), [1.2, 1.2]);
});
