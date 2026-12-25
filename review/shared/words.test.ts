import { test } from 'node:test';
import assert from 'node:assert/strict';
import { marked, type MarkedLine } from './words.ts';

type Lines = Parameters<typeof marked>[0];

const linesOf = (diff: string[]): Lines => diff.map((line) => ({ kind: line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : 'same', text: line.slice(1) }));
const shown = ({ pieces }: MarkedLine): string => pieces.map(({ text, changed }) => (changed ? `[${text}]` : text)).join('');
const show = (...diff: string[]): string[] => marked(linesOf(diff)).map(shown);

await test('only the words that changed are marked, on both sides', () => {
  assert.deepEqual(show('-Return it within 14 days, with the box.', '+Return it within 30 days, with the box.'), ['Return it within [14] days, with the box.', 'Return it within [30] days, with the box.']);
});

await test('a paragraph that only wraps elsewhere has no marks', () => {
  assert.deepEqual(show('-One two three', '-four five.', '+One two', '+three four five.'), ['One two three', 'four five.', 'One two', 'three four five.']);
});

await test('words added or removed next to each other form one mark', () => {
  assert.deepEqual(show('-We ship.', '+We ship on Monday morning.'), ['We ship.', 'We ship[ on Monday morning].']);
});

await test('a new line without an old one, and lines around it, stay as they are', () => {
  assert.deepEqual(show(' Before', '+New', ' After', '-Gone'), ['Before', 'New', 'After', 'Gone']);
});

await test('no word is lost or added in either version', () => {
  const before = ['-# Olaf', '-', '-It finds a song. It is fast, and small.'];
  const after = ['+# Olaf in Rust', '+', '+It is small, and it finds a song.', '+Try it.'];
  assert.deepEqual(marked(linesOf([...before, ...after])).map(({ pieces }) => pieces.map(({ text }) => text).join('')), [...before, ...after].map((line) => line.slice(1)));
});

await test('text that was rewritten has no marks, because most of it is new', () => {
  const [before, after] = ['Read the code before you merge.', 'Look at the clips, and decide whether it is what you asked for.'];
  assert.deepEqual(show(`-${before}`, `+${after}`), [before, after]);
});
