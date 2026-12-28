import test from 'node:test';
import assert from 'node:assert/strict';
import { changesIn } from './line-diff.ts';

const rangesIn = (before: string, after: string): number[][] =>
  changesIn(before.split(''), after.split('')).map(({ before: old, after: now }) => [old.from, old.to, now.from, now.to]);

await test('finds what changed, was added or was removed, also when the rest moved', () => {
  assert.deepEqual(rangesIn('abcdef', 'abcdef'), []);
  assert.deepEqual(rangesIn('abcdef', 'abXdef'), [[2, 3, 2, 3]]);
  assert.deepEqual(rangesIn('abcdef', 'abXYcdZf'), [[2, 2, 2, 4], [4, 5, 6, 7]]);
  assert.deepEqual(rangesIn('abcdef', 'adef'), [[1, 3, 1, 1]]);
  assert.deepEqual(rangesIn('', 'ab'), [[0, 0, 0, 2]]);
});

await test('lines that repeat do not turn the whole page into one change', () => {
  assert.deepEqual(rangesIn('a  b  a  b  ', 'a  b  X  b  '), [[6, 7, 6, 7]]);
  assert.deepEqual(rangesIn('  a  b  c  ', '  a  X  b  c  '), [[5, 5, 5, 8]]);
});

await test('a place that moved past another is a change, and nothing is lost', () => {
  assert.deepEqual(rangesIn('abcdef', 'aebcdf'), [[1, 1, 1, 2], [4, 5, 5, 5]]);
});
