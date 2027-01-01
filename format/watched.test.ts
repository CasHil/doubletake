import test from 'node:test';
import assert from 'node:assert/strict';
import type { Results } from './results.ts';
import { watchedIn } from './watched.ts';

type Criterion = Results['criteria'][number];
type Page = Results['pages'][number];

const added = (text: string): Page['words'][number] => ({ kind: 'added', text });
const removed = (text: string): Page['words'][number] => ({ kind: 'removed', text });
const gap: Page['words'][number] = { kind: 'gap', text: '' };
const spots = (count: number): Page['spots'] => Array.from({ length: count }, () => ({ before: 'b.png', after: 'a.png' }));

const page = (path: string, extra: Partial<Page> = {}): Page =>
  ({ path, options: {}, look: 'different', reason: null, before: 'b.png', after: 'a.png', spots: spots(1), moreSpots: 0, words: [added('Privacy')], ...extra });
const clip = (extra: Partial<Criterion> = {}): Criterion =>
  ({ n: 1, title: 'x', path: '/', options: {}, steps: ['Then see "Privacy"'], before: null, after: null, both: null, end: null, verdict: 'pass', reason: null, ...extra });
const watched = (criteria: Criterion[], pages: Page[]): string[] => [...watchedIn({ criteria, pages })].map(([{ path }, n]) => `${path} in ${n}`);

await test('the same new text on other pages counts as watched in the last clip that shows it', () => {
  const phone = { options: { phone: true } };
  const pages = [page('/'), page('/', phone), page('/start', phone), page('/demos')];
  assert.deepEqual(watched([clip(phone), clip({ n: 2, path: '/start', ...phone })], pages), ['/ in 2', '/ in 2', '/start in 2', '/demos in 2']);
  assert.deepEqual(watched([clip()], [page('/'), page('/demos', { words: [added('Terms')] }), page('/new', { look: 'same' })]), ['/ in 1']);
});

await test('text counts as seen in any case or spacing, also when it is gone, but never when only a part of it was seen', () => {
  const swapped = { words: [removed('Old  name'), added('New name')] };
  assert.deepEqual(watched([clip({ steps: ['Then see "new name"', 'And not see "Old name"'] })], [page('/', swapped)]), ['/ in 1']);
  assert.deepEqual(watched([clip({ steps: ['Then see "New name"'] })], [page('/', swapped)]), []);
  assert.deepEqual(watched([clip({ steps: ['Then see "New name"', 'And see "Old name"'] })], [page('/', swapped)]), []);
  assert.deepEqual(watched([clip()], [page('/', { words: [added('Privacy statement')] })]), []);
});

await test('a page with more to see than that text is not watched', () => {
  for (const extra of [{ spots: spots(2) }, { moreSpots: 1 }, { spots: [] }, { words: [] }, { reason: 'A part of it was not compared.' }]) assert.deepEqual(watched([clip()], [page('/', extra)]), []);
  assert.deepEqual(watched([clip()], [page('/'), page('/demos', { spots: spots(2) })]), ['/ in 1']);
  const twice = { words: [added('Privacy'), gap, added('Privacy')] };
  assert.deepEqual(watched([clip()], [page('/', twice), page('/demos', { ...twice, spots: spots(2) })]), ['/ in 1']);
});

await test('only a passing clip of something new counts, on that page and in that view', () => {
  const others: Partial<Criterion>[] = [
    { verdict: 'fail' }, { verdict: 'unchecked' }, { options: { kept: true } }, { path: '/start' },
    { options: { phone: true } }, { options: { dark: true } }, { options: { locale: 'nl' } },
    { steps: ['When go to "/start"', 'Then see "Privacy"'] }, { steps: ['Then look at "Privacy"', 'Then see "Privacy"'] }, { steps: ['When click "Privacy"'] },
  ];
  for (const other of others) assert.deepEqual(watched([clip(other)], [page('/')]), [], JSON.stringify(other));
  const view = { options: { phone: true, dark: true, locale: 'nl' } };
  assert.deepEqual(watched([clip(view)], [page('/', view)]), ['/ in 1']);
});
