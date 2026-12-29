import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Script } from './captions.ts';
import { afterAnswers, sharedLines } from './edit.ts';

type Line = Script['lines'][number];

const step = (text: string, at: number): Line => ({ text, tone: 'step', at });
const open = step('Open /', 0);

await test('both sides share their captions until one says something else', () => {
  const before = [open, step('Click "Copy"', 1), { text: 'Nothing says "Copied"', tone: 'fails', at: 3 } satisfies Line];
  const after = [open, step('Click "Copy"', 1), step('See "Copied"', 2), { text: 'It holds', tone: 'holds', at: 4 } satisfies Line];
  assert.deepEqual(sharedLines(before, after), { lines: before.slice(0, 2), until: 2 });
});

await test('each side has its own verdict, also when both say the same', () => {
  const lines = [open, { text: 'It holds', tone: 'holds', at: 2 } satisfies Line];
  assert.deepEqual(sharedLines(lines, lines), { lines: [open], until: 2 });
});

await test('no caption is shared when the sides start with another one', () => {
  assert.deepEqual(sharedLines([open], [step('Open /new', 0)]), { lines: [], until: 0 });
});

await test('the caption of the next step waits until the page answers the click', () => {
  const click = { start: 1, aim: 1, arrival: 1, cue: 1.5, answer: null, end: 2, stopped: false, looks: false };
  const lines = [open, step('Click "Search"', 1), step('See "Sencha"', 2), step('See "Assam"', 5)];
  assert.deepEqual(afterAnswers(lines, [{ moment: click }], [{ end: 3 }]).map(({ at }) => at), [0, 1, 3, 5]);
});
