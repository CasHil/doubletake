import test from 'node:test';
import assert from 'node:assert/strict';
import { coverBoth, movingParts, type Side } from './moving-parts.ts';
import { rowAt, type Box, type Picture } from './pixels.ts';

const [WIDTH, HEIGHT] = [480, 480];
const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom });

function drawn(...marks: [Box, number][]): Picture {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 3, 255);
  for (const [{ left, top, right, bottom }, colour] of marks) for (let y = top; y < bottom; y += 1) pixels.fill(colour, (y * WIDTH + left) * 3, (y * WIDTH + right) * 3);
  return { width: WIDTH, height: HEIGHT, pixels };
}

const side = (picture: Picture, { moving = [], texts = [] }: Partial<Side> = {}): Side => ({ picture, moving, texts });

const greyAt = (picture: Picture, x: number, y: number): boolean => rowAt(picture, y).subarray(x * 3, x * 3 + 3).equals(Buffer.from([208, 215, 222]));

await test('finds what moved, and takes the whole text it is in', () => {
  const digit = box(130, 100, 136, 110);
  const clock = box(60, 98, 140, 114);
  const parts = movingParts(drawn([digit, 0]), drawn(), [clock, box(60, 200, 140, 214)]);
  assert.equal(parts?.length, 1);
  const { before } = coverBoth({ before: side(drawn(), { moving: parts }), after: side(drawn()) });
  assert.deepEqual([[61, 100], [139, 113], [61, 90], [61, 205]].map(([x = 0, y = 0]) => greyAt(before, x, y)), [true, true, false, false]);
});

await test('gives up when more than a tenth moved, or the page got another size', () => {
  assert.equal(movingParts(drawn([box(0, 0, 480, 60), 0]), drawn(), []), null);
  assert.equal(movingParts(drawn([box(0, 0, 480, 36), 0]), drawn(), [])?.length, 1);
  assert.equal(movingParts({ ...drawn(), height: 400 }, drawn(), []), null);
});

const isGrey = (sides: Record<'before' | 'after', Picture>, x: number, y: number): boolean[] => [greyAt(sides.before, x, y), greyAt(sides.after, x, y)];

await test('covers the same part alike in both pictures, also when its text only moved on one branch', () => {
  const [clock, wider] = [box(60, 98, 140, 112), box(60, 98, 146, 112)];
  const both = coverBoth({ before: side(drawn([box(62, 100, 138, 110), 0]), { moving: [clock] }), after: side(drawn([box(62, 100, 144, 110), 0]), { moving: [wider] }) });
  assert.ok(both.before.pixels.equals(both.after.pixels));
  const one = coverBoth({ before: side(drawn([box(62, 100, 138, 110), 0]), { texts: [{ ...clock, text: 'At 12:03' }] }), after: side(drawn([box(62, 100, 144, 110), 0]), { moving: [wider], texts: [{ ...wider, text: 'At 12:04' }] }) });
  assert.ok(one.before.pixels.equals(one.after.pixels));
});

await test('covers the word behind a number in both pictures, also when the number only got longer on one branch', () => {
  const [number, longer, today, pushed] = [box(60, 98, 140, 112), box(60, 98, 200, 112), box(140, 98, 180, 112), box(152, 98, 200, 112)];
  const { before, after } = coverBoth({
    before: side(drawn([box(144, 100, 178, 110), 0]), { moving: [number], texts: [{ ...number, text: '9' }, { ...today, text: ' today' }] }),
    after: side(drawn([box(156, 100, 196, 110), 0]), { moving: [longer], texts: [{ ...box(60, 98, 152, 112), text: '10' }, { ...pushed, text: ' today' }] }),
  });
  assert.ok(before.pixels.equals(after.pixels));
});

await test('covers a line that gets another length on every visit alike, wherever it is anchored, unless something is beside it', () => {
  const short = box(200, 98, 240, 112);
  for (const long of [box(200, 98, 400, 112), box(40, 98, 240, 112), box(100, 98, 340, 112)]) {
    const { before, after } = coverBoth({ before: side(drawn(), { moving: [short] }), after: side(drawn(), { moving: [long] }) });
    assert.ok(before.pixels.equals(after.pixels));
    const beside = box(long.left === 200 ? 300 : 120, 100, long.left === 200 ? 310 : 130, 110);
    const kept = coverBoth({ before: side(drawn([beside, 0]), { moving: [short] }), after: side(drawn(), { moving: [long] }) });
    assert.equal(greyAt(kept.before, beside.left + 1, 105), false);
  }
});

await test('never covers what came in the place of a part that moved away', () => {
  const [clock, lower] = [box(60, 98, 140, 112), box(60, 112, 140, 126)];
  const moved = coverBoth({ before: side(drawn(), { moving: [clock] }), after: side(drawn([box(60, 98, 140, 112), 90]), { moving: [lower] }) });
  assert.deepEqual([isGrey(moved, 100, 105), isGrey(moved, 100, 120)], [[true, false], [false, true]]);
  const words = coverBoth({ before: side(drawn(), { moving: [clock], texts: [{ ...clock, text: '12:03' }] }), after: side(drawn(), { moving: [lower], texts: [{ ...clock, text: 'Down' }, { ...lower, text: '12:04' }] }) });
  assert.deepEqual(isGrey(words, 100, 105), [true, false]);
  const beside = coverBoth({ before: side(drawn(), { moving: [clock] }), after: side(drawn([box(60, 98, 70, 112), 90]), { moving: [box(70, 98, 150, 112)] }) });
  assert.deepEqual([isGrey(beside, 65, 105), isGrey(beside, 145, 105)], [[true, false], [false, true]]);
});

await test('leaves a picture that never moved alone', () => {
  const added = coverBoth({ before: side(drawn()), after: side(drawn(), { moving: [box(20, 20, 40, 40)] }) });
  assert.deepEqual(isGrey(added, 30, 30), [false, true]);
});
