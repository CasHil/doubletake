import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Script } from './captions.ts';
import { afterAnswers } from './edit.ts';

type Line = Script['lines'][number];

const step = (text: string, at: number): Line => ({ text, tone: 'step', at });
const open = step('Open /', 0);

await test('the caption of the next step waits until the page answers the click', () => {
  const click = { start: 1, aim: 1, arrival: 1, cue: 1.5, answer: null, end: 2, stopped: false, looks: false };
  const lines = [open, step('Click "Search"', 1), step('See "Sencha"', 2), step('See "Assam"', 5)];
  assert.deepEqual(afterAnswers(lines, [{ moment: click }], [{ end: 3 }]).map(({ at }) => at), [0, 1, 3, 5]);
});
