import test from 'node:test';
import assert from 'node:assert/strict';
import { coverBoth, movingParts } from './moving-parts.ts';
import { rowAt, type Box, type Picture } from './pixels.ts';

const [WIDTH, HEIGHT] = [480, 480];
const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom });

function drawn(...marks: [Box, number][]): Picture {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 3, 255);
  for (const [{ left, top, right, bottom }, colour] of marks) for (let y = top; y < bottom; y += 1) pixels.fill(colour, (y * WIDTH + left) * 3, (y * WIDTH + right) * 3);
  return { width: WIDTH, height: HEIGHT, pixels };
}

const greyAt = (picture: Picture, x: number, y: number): boolean => rowAt(picture, y).subarray(x * 3, x * 3 + 3).equals(Buffer.from([208, 215, 222]));

await test('finds what moved, and takes the whole text it is in', () => {
  const digit = box(130, 100, 136, 110);
  const clock = box(60, 98, 140, 114);
  const parts = movingParts(drawn([digit, 0]), drawn(), [clock, box(60, 200, 140, 214)]);
  assert.equal(parts?.length, 1);
  const { before } = coverBoth({ before: drawn(), after: drawn() }, { before: parts, after: [] });
  assert.deepEqual([[61, 100], [139, 113], [61, 90], [61, 205]].map(([x = 0, y = 0]) => greyAt(before, x, y)), [true, true, false, false]);
});

await test('gives up when more than a tenth moved, or the page got another size', () => {
  assert.equal(movingParts(drawn([box(0, 0, 480, 60), 0]), drawn(), []), null);
  assert.equal(movingParts(drawn([box(0, 0, 480, 36), 0]), drawn(), [])?.length, 1);
  assert.equal(movingParts({ ...drawn(), height: 400 }, drawn(), []), null);
});

await test('covers a part in both pictures, also when it only moved on one branch', () => {
  const covered = coverBoth({ before: drawn(), after: drawn() }, { before: [], after: [box(20, 20, 40, 40)] });
  assert.deepEqual([greyAt(covered.before, 30, 30), greyAt(covered.after, 30, 30)], [true, true]);
  const longer = coverBoth({ before: { ...drawn(), height: 400 }, after: drawn() }, { before: [], after: [box(20, 20, 40, 40)] });
  assert.deepEqual([greyAt(longer.before, 30, 30), greyAt(longer.after, 30, 30)], [false, true]);
});
