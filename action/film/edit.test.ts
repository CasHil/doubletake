import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Script } from './captions.ts';
import { sharedLines } from './edit.ts';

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
