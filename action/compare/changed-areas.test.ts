import test from 'node:test';
import assert from 'node:assert/strict';
import type { Picture } from './pixels.ts';
import { spotsIn } from './changed-areas.ts';

function drawn(height: number, ink: { x: number; y: number; w: number; h: number }[]): Picture {
  const [width, paper] = [1000, 250];
  const pixels = Buffer.alloc(width * height * 3, paper);
  for (let y = 0; y < height; y += 10) pixels.writeUInt16BE(y, y * width * 3);
  for (const { x, y, w, h } of ink) for (let row = y; row < y + h; row += 1) pixels.fill(20, (row * width + x) * 3, (row * width + x + w) * 3);
  return { width, height, pixels };
}

function shade(picture: Picture, { y, height, value }: { y: number; height: number; value: number }): Picture {
  for (let row = y; row < y + height; row += 1) picture.pixels.fill(value, (row * 1000 + 100) * 3, (row * 1000 + 160) * 3);
  return picture;
}

const withText = (tint: number, text: number): Picture => [{ y: 100, height: 60, value: tint }, { y: 600, height: 60, value: tint }, { y: 1100, height: 20, value: text }].reduce(shade, drawn(1500, []));

const has = ({ pixels }: Picture, colour: number[]): boolean => pixels.includes(Buffer.from(colour));

const sizes = (before: Picture, after: Picture): number[][] => spotsIn({ before, after }).map((spot) => [spot.before.width, spot.before.height, spot.after.width, spot.after.height]);

await test('cuts a readable strip around each change, and joins the ones that touch', () => {
  const after = drawn(3000, [{ x: 600, y: 1000, w: 30, h: 12 }, { x: 640, y: 1030, w: 30, h: 12 }, { x: 0, y: 2500, w: 700, h: 12 }]);
  assert.deepEqual(sizes(drawn(3000, []), after), [[796, 108, 796, 108], [440, 138, 440, 138]]);
  assert.deepEqual(sizes(after, after), []);
});

await test('a change that fills the page comes in parts, so none is shrunk', () => {
  const heights = sizes(drawn(2000, []), drawn(2000, [{ x: 0, y: 0, w: 1000, h: 2000 }])).map(([, height]) => height ?? 0);
  assert.equal(heights.length, 3);
  assert.ok(heights.every((height) => height <= 896), String(heights));
});

await test('the change is outlined, in red before and in green after', () => {
  const [spot] = spotsIn({ before: drawn(400, []), after: drawn(400, [{ x: 500, y: 200, w: 20, h: 10 }]) });
  assert.ok(spot);
  assert.deepEqual([has(spot.before, [207, 34, 46]), has(spot.after, [31, 136, 61]), has(spot.after, [207, 34, 46])], [true, true, false]);
});

await test('changes that touch get one outline, not two on top of each other', () => {
  const [spot] = spotsIn({ before: drawn(400, []), after: drawn(400, [{ x: 500, y: 200, w: 60, h: 10 }, { x: 500, y: 214, w: 60, h: 1 }]) });
  assert.ok(spot);
  const { pixels, width, height } = spot.after;
  const middle = Array.from({ length: height }, (_, y) => pixels.subarray((y * width + Math.round(width / 2)) * 3, (y * width + Math.round(width / 2)) * 3 + 3));
  const lines = middle.filter((pixel, y) => pixel.equals(Buffer.from([31, 136, 61])) && !middle[y - 1]?.equals(pixel));
  assert.equal(lines.length, 2);
});

await test('the largest change comes first, then the one at the top, where an inserted item starts to push the rest', () => {
  const marks = [100, 700, 1300, 1900].map((y, i) => ({ x: 500, y, w: 10 + i, h: 10 }));
  const heights = [40, 41, 42, 44];
  const after = drawn(3000, marks.map((mark, i) => ({ ...mark, h: heights[i] ?? 0 })));
  assert.deepEqual(sizes(drawn(3000, []), after).map(([, height]) => (height ?? 0) - 96), [44, 40, 42, 41]);
});

await test('text that loses its contrast comes before larger shapes that change a shade', () => {
  const heights = sizes(withText(100, 20), withText(110, 250)).map(([, height]) => (height ?? 0) - 96);
  assert.deepEqual(heights, [20, 60, 60]);
});

await test('leaves out a place in a shade nobody can tell apart, next to a real change', () => {
  const [ink, dot] = [{ x: 100, y: 1000, w: 60, h: 12 }, { y: 400, height: 4 }];
  const before = shade(drawn(1500, []), { ...dot, value: 200 });
  assert.equal(spotsIn({ before, after: shade(drawn(1500, [ink]), { ...dot, value: 203 }) }).length, 1);
  assert.equal(spotsIn({ before, after: shade(drawn(1500, [ink]), { ...dot, value: 220 }) }).length, 2);
});

await test('leaves out a place in a shade nobody can tell apart, next to one that only moved by a pixel', () => {
  const dot = { y: 400, height: 4 };
  const before = shade(drawn(1500, [{ x: 100, y: 1000, w: 60, h: 12 }]), { ...dot, value: 200 });
  const after = shade(drawn(1500, [{ x: 101, y: 1000, w: 60, h: 12 }]), { ...dot, value: 203 });
  assert.equal(spotsIn({ before, after }).length, 1);
});

await test('shows places in a shade nobody can tell apart only when there are too many of them to ignore', () => {
  const faint = (places: number, value: number): Picture => Array.from({ length: places }, (_, i) => ({ y: 200 + i * 300, height: 4, value })).reduce(shade, drawn(1500, []));
  assert.deepEqual([1, 3].map((places) => spotsIn({ before: faint(places, 200), after: faint(places, 203) }).length), [0, 3]);
});
