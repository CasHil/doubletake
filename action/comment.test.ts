import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT_VERSION, type Results } from '../format/results.ts';
import { commentFor, markerOf } from './comment.ts';
import { fakeGitHub } from './fixture/github.ts';
import { postComment } from './github.ts';

type Criterion = Results['criteria'][number];

const criterion = (changes: Partial<Criterion> = {}): Criterion => ({
  n: 1,
  title: 'Copying is confirmed',
  path: '/',
  options: {},
  steps: ['click "Copy"'],
  before: { clip: '1-before.gif', held: false, error: 'x' },
  after: { clip: '1-after.gif', held: true, error: null },
  verdict: 'pass',
  reason: null,
  ...changes,
});

const recorded = (criteria: Criterion[], changes: Partial<Results> = {}): Results => ({
  version: FORMAT_VERSION, sha: 'a'.repeat(40), baseSha: 'b'.repeat(40), preview: null, problems: [], none: null, criteria, pages: [], ...changes,
});

const headline = (results: Results): string => commentFor(results, null).split('\n')[1] ?? '';

const decoded = (markdown: string): string => markdown.replace(/&#(\d+);/g, (_all, code) => String.fromCodePoint(Number(code)));

await test('shows the clip from before next to the one from after', () => {
  const markdown = decoded(commentFor(recorded([criterion()], { preview: 'https://pr-7.example.com/?a=1&b="2"#top' }), 'https://github.com/me/app/blob/c0/pr-7/aaaaaaa'));
  assert.ok(markdown.startsWith(markerOf(null)));
  assert.match(markdown, /✅ 1 of 1 criteria pass/);
  assert.match(markdown, /<a href="https:\/\/pr-7\.example\.com\/\?a=1&b=%222%22#top">Preview<\/a>/);
  assert.match(markdown, /Before: doesn't hold<\/th>.*After: holds<\/th>/);
  assert.match(markdown, /blob\/c0\/pr-7\/aaaaaaa\/1-before\.gif\?raw=true".*<td><img src="https:.*1-after\.gif\?raw=true"/);
});

await test('unchecked never looks like a pass', () => {
  const unchecked = criterion({ before: { clip: null, held: null, error: 'x' }, verdict: 'unchecked', reason: 'No base app.' });
  const markdown = commentFor(recorded([unchecked]), 'https://clips');
  assert.doesNotMatch(markdown, /✅/);
  assert.match(markdown, /### ⚠️ 0 of 1 criteria pass, 1 unchecked/);
  assert.match(markdown, /\[!WARNING\]\n> No base app/);
  assert.equal(headline(recorded([criterion(), unchecked, criterion({ verdict: 'fail' })])), '### ❌ 1 of 3 criteria pass, 1 fail, 1 unchecked');
});

await test('problems, missing criteria and "None" have their own headline', () => {
  assert.match(headline(recorded([], { problems: ['No section'] })), /❌ Criteria missing/);
  assert.match(headline(recorded([criterion()], { problems: ['Split it'] })), /❌ 1 of 1/);
  assert.match(headline(recorded([], { none: 'only CI' })), /✅ Nothing a visitor sees changes/);
});

await test('text from the pull request stays text', () => {
  const nasty = '</table><img src=x onerror=y> **b** [a](https://evil.example) `c` @someone #12 www.evil.example \n\n# Big ✅ \u202Egnp';
  const markdown = commentFor(recorded([criterion({ title: nasty, path: nasty, steps: [nasty], verdict: 'fail', reason: nasty })], { problems: [nasty], none: nasty, preview: 'javascript:alert(1)' }), null);
  assert.doesNotMatch(markdown, /onerror=|\*\*|\]\(|`|@|https:|www\.|\n# |\u202E|javascript/);
  assert.match(markdown, /&#64;&#8203;someone &#35;&#8203;12/);
});

await test('pages that look different are shown, also when the description says that nothing changes', () => {
  const page = { path: '/<pricing>', options: { phone: true }, look: 'different' as const, reason: null, before: 'page-1-before.png', after: 'page-1-after.png', spots: [], moreSpots: 0, words: [] };
  const markdown = decoded(commentFor(recorded([], { none: 'only the build', pages: [page, { ...page, path: '/login', look: 'unchecked', reason: 'It stayed empty.' }] }), 'https://github.com/me/app/blob/c0/pr-7/aaaaaaa'));
  assert.match(markdown, /⚠️ The description says that nothing visible changes, but a page looks different/);
  assert.match(markdown, /1 of 2 compared pages look different, 1 unchecked/);
  assert.match(markdown, /<code>\/login \(phone\)<\/code>: It stayed empty/);
  assert.match(markdown, /<details open><summary><code>\/<pricing><\/code> \(phone\).*page-1-before\.png\?raw=true".*page-1-after\.png\?raw=true"/s);
});

await test('a changed page shows its words and close-ups, once for the views that look alike', () => {
  const spots = Array.from({ length: 5 }, (_, i) => ({ before: `spot-${i}-before.png`, after: `spot-${i}-after.png` }));
  const words = [{ kind: 'removed' as const, text: 'slide 4 to 6' }, { kind: 'added' as const, text: 'slides 4 to 6 </pre>' }];
  const page = { path: '/plan', options: {}, look: 'different' as const, reason: null, before: 'a.png', after: 'b.png', spots, moreSpots: 1, words };
  const raw = commentFor(recorded([], { none: 'x', pages: [page, { ...page, options: { dark: true } }] }), 'https://github.com/me/app/blob/c0/pr-7/aaaaaaa');
  assert.equal(raw.split('</pre>').length, 2);
  const markdown = decoded(raw);
  assert.match(markdown, /<pre lang="diff">- slide 4 to 6\n\+ slides 4 to 6 <\/pre><\/pre>/);
  assert.match(markdown, /<code>\/plan<\/code> \(desktop\) \(dark\)<\/summary>/);
  assert.equal(markdown.match(/<details/g)?.length, 1);
  assert.deepEqual(markdown.match(/spot-\d-after/g), ['spot-0-after', 'spot-1-after', 'spot-2-after']);
  assert.match(markdown, /3 more places changed\..*Whole page: <a href="[^"]+a\.png\?raw=true">before<\/a>/s);
});

await test('many changed pages leave room for the criteria', () => {
  const words = Array.from({ length: 12 }, () => ({ kind: 'added' as const, text: '"'.repeat(500) }));
  const pages = Array.from({ length: 20 }, (_, i) => ({ path: `/page-${i}`, options: {}, look: 'different' as const, reason: null, before: `${i}-a.png`, after: `${i}-b.png`, spots: [], moreSpots: 0, words }));
  const markdown = decoded(commentFor(recorded([criterion()], { pages }), null));
  assert.match(markdown, /Copying is confirmed: pass/);
  assert.match(markdown, /\d+ more compared pages don't fit here/);
  assert.ok(commentFor(recorded([criterion()], { pages }), null).length < 65_536);
});

await test('a very long list still fits in a comment', () => {
  const markdown = commentFor(recorded(Array.from({ length: 200 }, (_, i) => criterion({ n: i + 1, title: '"'.repeat(500) }))), null);
  assert.ok(markdown.length < 65_536);
  assert.match(markdown, /more criteria don't fit here/);
});

await test('one comment is updated in place, wherever it is in the thread', async (t) => {
  const talk = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, body: `quoting ${markerOf(null)}` }));
  const github = await fakeGitHub(t, 4394, talk);
  const target = { api: github.api, token: 'secret', repo: 'me/app', pr: 7 };
  await postComment(target, `${markerOf(null)}\nfirst`);
  await postComment(target, `${markerOf(null)}\nsecond`);
  assert.deepEqual(github.comments.slice(120).map(({ body }) => body), [`${markerOf(null)}\nsecond`]);
  assert.deepEqual([...github.tokens], ['Bearer secret']);
});

const of = (name: string, criteria: Criterion[]): string => commentFor(recorded(criteria, { app: { name, all: ['shop', 'admin'], elsewhere: 1 } }), null);

await test('two apps in one repository each keep their own comment', async (t) => {
  const github = await fakeGitHub(t, 4388);
  const target = { api: github.api, token: 'secret', repo: 'me/app', pr: 7 };
  for (const body of [of('shop', [criterion()]), of('admin', []), of('shop', [criterion({ verdict: 'fail' })])]) await postComment(target, body);
  assert.deepEqual(github.comments.map(({ body }) => decoded(body).split('\n').slice(0, 2)), [
    ['<!-- doubletake: shop -->', '### ❌ shop: 0 of 1 criteria pass, 1 fail'],
    ['<!-- doubletake: admin -->', '### ✅ admin: No criterion is about this app'],
  ]);
});

await test('a comment that belongs to someone else is left alone, and a refusal is an error', async (t) => {
  const github = await fakeGitHub(t, 4395, [{ id: 1, body: `${markerOf(null)} not ours`, locked: true }]);
  const target = { api: github.api, token: 'secret', repo: 'me/app', pr: 7 };
  await postComment(target, `${markerOf(null)}\nours`);
  assert.deepEqual(github.comments.map(({ body }) => body), [`${markerOf(null)} not ours`, `${markerOf(null)}\nours`]);
  await assert.rejects(postComment({ ...target, pr: 8 }, 'x'), /GitHub refused to list the comments \(403\)/);
});

await test('a moment without GitHub does not lose the comment', async (t) => {
  const github = await fakeGitHub(t, 4390);
  github.outage.answers = 1;
  await postComment({ api: github.api, token: 'secret', repo: 'me/app', pr: 7 }, `${markerOf(null)}\nposted`);
  assert.deepEqual(github.comments.map(({ body }) => body), [`${markerOf(null)}\nposted`]);
});
