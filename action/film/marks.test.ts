import test from 'node:test';
import assert from 'node:assert/strict';
import type { Text } from '../compare/moving-parts.ts';
import { marksOf, onlyIn } from './marks.ts';

const line = (text: string, top: number): Text[] => text.split(' ').map((word, i) => ({ text: word, left: i * 50, top, right: i * 50 + 40, bottom: top + 16 }));
const area = (top: number, bottom: number) => ({ left: 0, top, right: 1000, bottom, empty: false });
const alone = (one: string, other: string): string => {
  const words = one.split(' ');
  return [...onlyIn(words, other.split(' '))].map((i) => words[i]).join(' ');
};

await test('finds only the words that are new, also between words that come back', () => {
  assert.equal(alone('the red chair and the lamp', 'the chair and the lamp'), 'red');
  assert.equal(alone('the chair and the lamp', 'the red chair and the lamp'), '');
  assert.equal(alone('a b a b c a', 'a b c a'), 'a b');
  assert.equal(alone('free for 30 days', 'free for 14 days'), '30');
  assert.equal(alone('new', ''), 'new');
});

await test('marks what is gone before and what is new after, one stroke for each line', () => {
  const marks = marksOf({ before: line('Costs nine dollars', 100), after: [...line('Costs ten whole', 100), ...line('dollars', 120)] }, { before: [area(95, 120)], after: [area(95, 140)] });
  assert.deepEqual(marks.before, [{ kind: 'words', boxes: [{ left: 50, top: 100, right: 90, bottom: 116 }] }]);
  assert.deepEqual(marks.after, [{ kind: 'words', boxes: [{ left: 50, top: 100, right: 140, bottom: 116 }] }]);
});

await test('text that only moved to another line has no mark, a picture beside changed text has a ring', () => {
  const after = marksOf({ before: line('One two three', 100), after: [...line('Zero', 100), ...line('One two three', 200)] }, { before: [area(95, 120)], after: [area(95, 120), area(195, 220), area(300, 400)] }).after;
  assert.deepEqual(after.map(({ kind, boxes }) => [kind, boxes.map(({ top }) => top)]), [['words', [100]], ['ring', [300]]]);
});

await test('a change without other words has a ring on both sides, and nothing where a side has nothing', () => {
  const words = { before: line('Buy', 100), after: line('Buy', 100) };
  const both = marksOf(words, { before: [area(95, 120)], after: [area(95, 120)] });
  assert.deepEqual([both.before[0]?.kind, both.after[0]?.kind], ['ring', 'ring']);
  assert.deepEqual(marksOf({ before: [], after: [] }, { before: [{ ...area(99, 101), empty: true }], after: [area(95, 120)] }).before, []);
});

await test('a word next to the new ones, on a line that was half empty, stays without a mark', () => {
  const words = { before: line('It holds results', 100), after: line('It holds results and versions', 100) };
  const { before, after } = marksOf(words, { before: [{ left: 145, top: 95, right: 300, bottom: 120, empty: true }], after: [{ left: 90, top: 95, right: 300, bottom: 120, empty: false }] });
  assert.deepEqual([before, after[0]?.boxes.map(({ left, right }) => [left, right])], [[], [[150, 240]]]);
});

await test('a short word that happens to come back does not cut a new sentence in pieces', () => {
  const { after } = marksOf({ before: line('Only one', 40), after: [...line('Only one', 40), ...line('This holds one clip and more', 100)] }, { before: [{ ...area(90, 92), empty: true }], after: [area(95, 120)] });
  assert.deepEqual(after[0]?.boxes.map(({ left, right }) => [left, right]), [[0, 290]]);
});

const marked = (before: string, after: string): number[][] | undefined =>
  marksOf({ before: line(before, 100), after: line(after, 100) }, { before: [area(95, 120)], after: [area(95, 120)] }).before[0]?.boxes.map(({ left, right }) => [left / 50, (right + 10) / 50]);

await test('words that stayed have no mark, also when the text on both sides of them changed', () => {
  assert.deepEqual(marked('Free on orders over fifty this week. See the terms.', 'Free on all orders this week. Read our rules.'), [[3, 5], [7, 10]]);
  assert.deepEqual(marked('seats 9 10 11', 'seats 8 10 12'), [[1, 2], [3, 4]]);
});

await test('of two texts that changed places only one is marked, and the same one on both sides', () => {
  const words = { before: line('Contact us Home About', 100), after: line('Home About Contact us', 100) };
  const { before, after } = marksOf(words, { before: [area(95, 120)], after: [area(95, 120)] });
  assert.deepEqual([before, after].map((marks) => marks[0]?.boxes.map(({ left, right }) => [left, right])), [[[0, 90]], [[100, 190]]]);
});
