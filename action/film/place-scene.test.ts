import test from 'node:test';
import assert from 'node:assert/strict';
import type { Text } from '../compare/moving-parts.ts';
import type { Changed } from './marks.ts';
import { momentsOf, sceneOf, type Place } from './place-scene.ts';

const sharp = [{ top: 0, height: 3000, png: Buffer.alloc(0) }];
const words = (tops: number[], text: string): Text[] => tops.map((top) => ({ text, left: 20, top, right: 100, bottom: top + 16 }));
const area = (top: number, bottom: number): Changed => ({ left: 15, top, right: 105, bottom, empty: false });
const place = (after: number[], before: number[] = [1000]): Place => ({
  before: { sharp, words: words(before, 'old') },
  after: { sharp, words: words(after, 'new') },
  changed: { before: [area(Math.min(...before) - 5, Math.max(...before) + 21)], after: [area(Math.min(...after) - 5, Math.max(...after) + 21)] },
});

await test('the change is at the same height on both sides, also when it moved down the page', () => {
  const { parts: [part], height } = sceneOf(place([1400]), 390);
  assert.ok(part);
  assert.equal(1000 - part.tops.before, 1400 - part.tops.after);
  assert.ok(1000 - part.tops.before > 0 && 1016 - part.tops.before < height);
});

await test('what is gone is struck through first, then what is new is marked, and it stays that way to be read', () => {
  const moments = momentsOf(sceneOf(place([1000]), 390));
  const marked = moments.findIndex(({ drawn }) => drawn.after > 0);
  assert.equal(moments[marked]?.drawn.before, 1);
  assert.deepEqual(moments[0]?.drawn, { before: 0, after: 0 });
  const read = moments.filter(({ drawn }) => drawn.after === 1);
  assert.ok(read.length >= 2 * 25, `only ${read.length} pictures`);
});

await test('a change that is taller than the window is shown in parts, down to its end, and every mark is drawn', () => {
  const tops = Array.from({ length: 30 }, (_, i) => 1000 + i * 24);
  const { parts, height, marks } = sceneOf(place(tops), 390);
  const last = parts.at(-1);
  assert.ok(last && parts.length > 2);
  assert.ok(last.tops.after + height >= 1000 + 29 * 24 + 16);
  assert.equal(last.drawn.after + last.strokes.after, marks.after.length);
  assert.equal(new Set(parts.map(({ tops: { before } }) => before)).size, 1);
});

await test('no line of text is cut in half at the top or the bottom of the window', () => {
  const text = Array.from({ length: 60 }, (_, i) => 700 + i * 27);
  const { before } = place([1000]);
  const lines = { sharp, words: words(text, 'same') };
  const { parts: [part], height } = sceneOf({ before: { ...before, words: lines.words }, after: { ...lines, words: [...lines.words] }, changed: place([1000]).changed }, 390);
  assert.ok(part);
  for (const edge of [part.tops.before, part.tops.before + height]) assert.ok(text.every((top) => top >= edge || top + 16 <= edge), `cut at ${edge}`);
});

await test('no part of a tall change ends halfway a line of text, whatever the space between the lines', () => {
  for (const space of [18, 24, 32, 36, 40, 42, 46, 48, 52, 56, 60, 64, 72, 80]) {
    const lines = (tops: number[], text: string): Text[] => words(tops.map((nth) => 100 + nth * space), text);
    const [around, changed] = [Array.from({ length: 60 }, (_, i) => i).filter((i) => i < 20 || i >= 40), Array.from({ length: 20 }, (_, i) => 20 + i)];
    const tall = [area(100 + 20 * space - 5, 116 + 39 * space + 5)];
    const { parts, height } = sceneOf({ before: { sharp, words: [...lines(around, 'same'), ...lines(changed, 'old')] }, after: { sharp, words: [...lines(around, 'same'), ...lines(changed, 'new')] }, changed: { before: tall, after: tall } }, 390);
    const edges = parts.flatMap(({ tops }) => [tops.after, tops.after + height]);
    const cut = edges.filter((edge) => lines([...around, ...changed], '').some(({ top, bottom }) => top < edge && bottom > edge));
    assert.deepEqual(cut, [], `lines ${space} px apart`);
  }
});

await test('both sides start at the same line, also when only one of them has other text near the top', () => {
  const above = words([780, 844, 908], 'same');
  const one = place([1000]);
  const { parts: [part] } = sceneOf({ ...one, before: { sharp, words: [...above, ...one.before.words] }, after: { sharp, words: [...above, { text: 'new', left: 200, top: 865, right: 240, bottom: 881 }, ...one.after.words] } }, 390);
  assert.equal(part?.tops.before, part?.tops.after);
});

await test('a line that is only there after starts at the same height as the gap it came in', () => {
  const above = words([780, 844, 908], 'same');
  const { parts: [part] } = sceneOf({ before: { sharp, words: above }, after: { sharp, words: [...above, ...words([1000], 'new')] }, changed: { before: [{ ...area(999, 1001), empty: true }], after: [area(995, 1021)] } }, 390);
  assert.equal(part?.tops.before, part?.tops.after);
});

const onlyAfter = (top: number): Place['changed'] => ({ before: [{ ...area(999, 1001), empty: true }], after: [area(top - 5, top + 21)] });

await test('another change that is in view is marked too, one that is out of view is not', () => {
  const text = words([1000, 1060, 1400], 'new');
  const { marks, parts } = sceneOf({ before: { sharp, words: [] }, after: { sharp, words: text }, changed: onlyAfter(1000), others: [onlyAfter(1060), onlyAfter(1400)] }, 390);
  assert.deepEqual(marks.after.map(({ top }) => top), [1000, 1060]);
  assert.equal(parts[0]?.strokes.after, 2);
});

await test('a change beside the window of a wide page is not marked, one inside it is', () => {
  const beside = { text: 'new', left: 1000, top: 1060, right: 1080, bottom: 1076 };
  const others = [onlyAfter(1060), { before: onlyAfter(1060).before, after: [{ ...area(1055, 1081), left: 995, right: 1085 }] }];
  const { left, width, marks, parts } = sceneOf({ before: { sharp, words: [] }, after: { sharp, words: [...words([1000, 1060], 'new'), beside] }, changed: onlyAfter(1000), others }, 1280);
  assert.ok(left + width < beside.left);
  assert.deepEqual(marks.after.map((mark) => [mark.top, mark.right <= left + width]), [[1000, true], [1060, true]]);
  assert.equal(parts[0]?.strokes.after, 2);
});
