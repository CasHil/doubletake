import test from 'node:test';
import assert from 'node:assert/strict';
import { looksAlike, onlyShifted } from './harmless-differences.ts';
import type { Picture } from './pixels.ts';

const [WIDTH, HEIGHT] = [60, 40];

function bar(top: number, { height = 6, colour = 20, edge = colour }: { height?: number; colour?: number; edge?: number } = {}): Picture {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 3, 250);
  pixels.fill(edge, top * WIDTH * 3, (top + 1) * WIDTH * 3);
  pixels.fill(colour, (top + 1) * WIDTH * 3, (top + height) * WIDTH * 3);
  return { width: WIDTH, height: HEIGHT, pixels };
}

const rows = { from: 8, to: 20 };
const nudged = (before: Picture, after: Picture): boolean => onlyShifted({ before, after }, { before: rows, after: rows, left: 0, right: WIDTH });

await test('something that moved by a pixel, or is drawn between two pixels, was only nudged', () => {
  assert.equal(nudged(bar(10), bar(11)), true);
  assert.equal(nudged(bar(10), bar(10, { edge: 130 })), true);
});

await test('something that moved further, grew, appeared or disappeared is a change', () => {
  assert.equal(nudged(bar(10), bar(13)), false);
  assert.equal(nudged(bar(10), bar(10, { height: 9 })), false);
  assert.equal(nudged(bar(30), bar(10, { height: 1 })), false);
  assert.equal(nudged(bar(10, { height: 1 }), bar(30)), false);
});

await test('something that only got a slightly different colour is a change', () => {
  assert.equal(nudged(bar(10), bar(10, { colour: 24 })), false);
  assert.equal(nudged(bar(10, { colour: 24 }), bar(11)), false);
  assert.equal(nudged(bar(10, { height: 1, colour: 230 }), bar(10, { height: 1, colour: 220 })), false);
});

await test('a few pixels in a shade nobody can tell apart look alike', () => {
  const thin = bar(10, { height: 5 });
  assert.equal(looksAlike({ before: thin, after: bar(10, { height: 5, colour: 28 }) }), true);
  assert.equal(looksAlike({ before: thin, after: bar(10, { height: 5, colour: 29 }) }), false);
  assert.equal(looksAlike({ before: thin, after: bar(10) }), false);
  assert.equal(looksAlike({ before: bar(10, { height: 20 }), after: bar(10, { height: 20, colour: 21 }) }), false);
  assert.equal(looksAlike({ before: bar(10), after: { ...bar(10), height: 20, pixels: bar(10).pixels.subarray(0, 20 * WIDTH * 3) } }), false);
});
