import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT_VERSION, type Results } from '../../format/results.ts';
import { commentFor, MARKER } from './comment.ts';
import { fakeGitHub } from '../fixture/github.ts';
import { postComment } from './github.ts';
import { versionsComment } from './versions-comment.ts';
import type { Versions } from '../../format/versions.ts';

type Criterion = Results['criteria'][number];

const criterion = (changes: Partial<Criterion> = {}): Criterion => ({
  n: 1,
  title: 'Copying is confirmed',
  path: '/',
  options: {},
  steps: ['click "Copy"'],
  before: { clip: '1-before.gif', held: false, error: 'x' },
  after: { clip: '1-after.gif', held: true, error: null },
  both: null,
  end: null,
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
  assert.ok(markdown.startsWith(MARKER));
  assert.match(markdown, /✅ 1 of 1 criteria pass/);
  assert.match(markdown, /<a href="https:\/\/pr-7\.example\.com\/\?a=1&b=%222%22#top">Preview<\/a>/);
  assert.match(markdown, /Before: doesn't hold<\/th>.*After: holds<\/th>/);
  assert.match(markdown, /blob\/c0\/pr-7\/aaaaaaa\/1-before\.gif\?raw=true".*<td><img src="https:.*1-after\.gif\?raw=true"/);
});

const shown = (changes: Partial<Criterion>): string => decoded(commentFor(recorded([criterion(changes)]), 'https://github.com/me/app/blob/c0/pr-7/aaaaaaa'));

await test('a clip with both takes in it stands under both headers', () => {
  const both = { sideBySide: '1-side-by-side.webp', stacked: '1-stacked.webp' };
  const take = { clip: null, held: true, error: null };
  const markdown = shown({ both, before: { ...take, held: false }, after: take });
  assert.match(markdown, /Before: doesn't hold<\/th>.*After: holds<\/th><\/tr>\n<tr><td colspan="2"><img src="[^"]*1-side-by-side\.webp\?raw=true" width="840" alt="Before and after: Copying is confirmed"><\/td><\/tr>/);
  assert.doesNotMatch(markdown, /stacked|Couldn't run/);
  assert.match(shown({ both, options: { phone: true } }), /side-by-side\.webp\?raw=true" width="520"/);
});

await test('a click on the line above a clip hides it, and there is nothing to hide without clips', () => {
  const both = { sideBySide: '1-side-by-side.webp', stacked: '1-stacked.webp' };
  assert.match(shown({ both }), /<details open><summary>Hide or show the clip<\/summary>\n\n<table>.*side-by-side.*<\/table>\n\n<\/details>/s);
  assert.doesNotMatch(commentFor(recorded([criterion({ both })]), null), /<details/);
});

await test('a criterion that holds on both sides shows where it ends differently', () => {
  const spots = Array.from({ length: 4 }, (_, i) => ({ before: `1-end-spot-${i}-before.png`, after: `1-end-spot-${i}-after.png` }));
  const end = { look: 'different' as const, reason: null, before: '1-end-before.png', after: '1-end-after.png', spots, moreSpots: 0 };
  const markdown = shown({ end });
  assert.match(markdown, /holds before and after, but it ends with a different picture:\n\n<table>.*1-end-spot-0-before\.png/);
  assert.equal(markdown.match(/1-end-spot-\d-after/g)?.length, 3);
  assert.match(markdown, /1 more place changed\.\n\nWhole picture: .*1-end-before\.png/);
  assert.match(shown({ end: { ...end, look: 'unchecked', reason: 'It kept moving.' } }), /\nIt kept moving\.\n/);
  assert.doesNotMatch(shown({ end: { ...end, look: 'same' } }), /1-end/);
});

const different = (path: string): Results['pages'][number] => ({ path, options: {}, look: 'different', reason: null, before: null, after: null, spots: [], moreSpots: 0, words: [] });

await test('the headline says when more changed than the new criteria cover', () => {
  const kept = criterion({ n: 2, path: '/menu', options: { kept: true }, end: { look: 'different', reason: null, before: null, after: null, spots: [], moreSpots: 0 } });
  const pages = ['/', '/a', '/a', '/b', '/c', '/d', '/e', '/f'].map(different);
  const markdown = decoded(commentFor(recorded([criterion(), kept], { pages }), null));
  assert.match(markdown, /### 👀 2 of 2 criteria pass, but more looks different\n\nNo new criterion covers what changed here: <code>\/a<\/code>, .*<code>\/e<\/code>, 1 more page, the end of criterion 2\.\n/);
  assert.ok(markdown.indexOf('<summary><code>/f</code>') < markdown.indexOf('<summary><code>/</code>'));
  assert.equal(headline(recorded([criterion()], { pages: [different('/')] })), '### ✅ 1 of 1 criteria pass');
  assert.equal(headline(recorded([criterion({ verdict: 'fail' })], { pages })), '### ❌ 0 of 1 criteria pass, 1 fail');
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

await test('a page that was compared in part never looks like one that is the same', () => {
  const reason = 'A part of it was not compared.';
  const markdown = decoded(commentFor(recorded([criterion()], { pages: [{ ...different('/'), look: 'same' }, { ...different('/status'), look: 'same', reason }, { ...different('/menu'), reason }] }), null));
  assert.match(markdown, /#### ⚠️ 1 of 3 compared pages look different, 1 the same except for a part that wasn't compared\n- <code>\/status<\/code>: A part of it was not compared\.\n/);
  assert.match(markdown, /<code>\/menu<\/code>.*<\/summary>\n\nA part of it was not compared\./);
  assert.match(decoded(headline(recorded([], { none: 'only CI', pages: [{ ...different('/'), look: 'same', reason }] }))), /⚠️ .*not every page could be compared/);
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
  const omitted = Number(/(\d+) more compared pages don't fit here/.exec(markdown)?.[1]);
  assert.ok(omitted > 0);
  assert.equal((markdown.match(/<details/g)?.length ?? 0) + omitted, 20);
  assert.match(markdown, /20 of 20 compared pages look different/);
  assert.ok(commentFor(recorded([criterion()], { pages }), null).length < 65_536);
});

await test('omitted pages are counted, also when views look alike', () => {
  const words = Array.from({ length: 12 }, () => ({ kind: 'added' as const, text: '"'.repeat(500) }));
  const alike = (i: number) => [{}, { dark: true }, { phone: true }].map((options) => ({ path: `/page-${i}`, options, look: 'different' as const, reason: null, before: `${i}-a.png`, after: `${i}-b.png`, spots: [], moreSpots: 0, words }));
  const pages = Array.from({ length: 20 }, (_, i) => alike(i)).flat();
  const markdown = decoded(commentFor(recorded([criterion()], { pages }), null));
  const omitted = Number(/(\d+) more compared pages don't fit here/.exec(markdown)?.[1]);
  assert.equal((markdown.match(/<details/g)?.length ?? 0) * 3 + omitted, 60);
  assert.equal(omitted % 3, 0);
});

await test('many criteria still say how many pages differ or are unchecked', () => {
  const criteria = Array.from({ length: 200 }, (_, i) => criterion({ n: i + 1, title: '"'.repeat(500) }));
  const pages = [{ path: '/gone', options: {}, look: 'unchecked' as const, reason: 'It stayed empty.', before: null, after: null, spots: [], moreSpots: 0, words: [] }];
  const markdown = decoded(commentFor(recorded(criteria, { pages }), null));
  assert.match(markdown, /more criteria don't fit here/);
  assert.match(markdown, /0 of 1 compared pages look different, 1 unchecked/);
  assert.ok(markdown.length < 65_536);
});

await test('one page that is left out is counted as one', () => {
  const words = Array.from({ length: 12 }, () => ({ kind: 'added' as const, text: '"'.repeat(500) }));
  const pages = [1, 2].map((i) => ({ path: `/p${i}`, options: {}, look: 'different' as const, reason: null, before: `${i}-a.png`, after: `${i}-b.png`, spots: [], moreSpots: 0, words }));
  const markdown = decoded(commentFor(recorded([criterion()], { pages }), null));
  assert.equal(markdown.split('<details').length - 1, 1);
  assert.match(markdown, /\n1 more compared page doesn't fit here\. results\.json, next to the clips, has everything\./);
});

await test('a very long list still fits in a comment', () => {
  const markdown = commentFor(recorded(Array.from({ length: 200 }, (_, i) => criterion({ n: i + 1, title: '"'.repeat(500) }))), null);
  assert.ok(markdown.length < 65_536);
  assert.match(markdown, /more criteria don't fit here/);
});

await test('one comment is updated in place, wherever it is in the thread', async (t) => {
  const talk = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, body: `quoting ${MARKER}` }));
  const github = await fakeGitHub(t, talk);
  const target = { api: github.api, token: 'secret', repo: 'me/app', pr: 7 };
  await postComment(target, `${MARKER}\nfirst`);
  await postComment(target, `${MARKER}\nsecond`);
  assert.deepEqual(github.comments.slice(120).map(({ body }) => body), [`${MARKER}\nsecond`]);
  assert.deepEqual([...github.tokens], ['Bearer secret']);
});

await test('a comment that belongs to someone else is left alone, and a refusal is an error', async (t) => {
  const github = await fakeGitHub(t, [{ id: 1, body: `${MARKER} not ours`, locked: true }]);
  const target = { api: github.api, token: 'secret', repo: 'me/app', pr: 7 };
  await postComment(target, `${MARKER}\nours`);
  assert.deepEqual(github.comments.map(({ body }) => body), [`${MARKER} not ours`, `${MARKER}\nours`]);
  await assert.rejects(postComment({ ...target, pr: 8 }, 'x'), /GitHub refused to list the comments \(403\)/);
});

await test('a moment without GitHub does not lose the comment', async (t) => {
  const github = await fakeGitHub(t);
  github.outage.answers = 1;
  await postComment({ api: github.api, token: 'secret', repo: 'me/app', pr: 7 }, `${MARKER}\nposted`);
  assert.deepEqual(github.comments.map(({ body }) => body), [`${MARKER}\nposted`]);
});

const place = { x: 0, y: 0, width: 1, height: 1 };
const version: Versions['versions'][number] = { letter: 'A', title: 'Type it', given: '/', steps: [], held: true, error: null, place };
const asked: Versions = {
  version: 1, sha: 'a'.repeat(40), baseSha: 'b'.repeat(40), preview: null, problems: [], phone: true,
  clip: { file: 'versions.webp', width: 1216, height: 2788 }, now: { held: false, error: 'No button.', place },
  versions: [version, { ...version, letter: 'B', title: 'Count <up>', held: false, error: 'Expected to see "@anna"' }],
};
const AT = 'https://github.com/me/app/blob/abc/pr-7/aaaaaaa';

await test('shows the clip, asks for a letter, and says which version does not hold', () => {
  const comment = versionsComment(asked, AT);
  assert.match(comment, /^<!-- doubletake -->\n### Pick a version: A or B\n/);
  assert.ok(comment.includes(`<img src="${AT}/versions.webp?raw=true" width="520" alt="Now, A: Type it, B: Count &#60;up&#62;">`));
  assert.match(comment, /> ❌ B, Count &#60;up&#62;: Expected to see /);
  assert.doesNotMatch(comment, /@anna|❌ A|No button/);
  assert.match(comment, /Until then there is nothing to merge/);
});

await test('asks for no pick when the versions cannot be compared, or their clip is missing', () => {
  const unread = versionsComment({ ...asked, clip: null, problems: ['Give two or three.'] }, AT);
  assert.match(unread, /The versions can't be compared yet\n[^]*\[!CAUTION\]\n> Give two or three/);
  assert.doesNotMatch(unread, /Answer with a letter|<img/);
  const notUploaded = versionsComment(asked, null);
  assert.match(notUploaded, /### ❌ The versions can't be compared yet\n[^]*The clip couldn't be published/);
  assert.doesNotMatch(notUploaded, /Pick a version|Answer with a letter/);
});

await test('says what is missing from the clip, and offers only what can be seen in it', () => {
  const missing = { held: null, error: 'The app did not start.', place: null };
  const withoutNow = versionsComment({ ...asked, now: missing, versions: [version, { ...version, ...missing, letter: 'B', title: 'Count up' }, { ...version, letter: 'C', title: 'Tap' }] }, AT);
  assert.match(withoutNow, /### Pick a version: A or C\n/);
  assert.match(withoutNow, /> ⚠️ Now: The app did not start[^]*> ⚠️ B, Count up: The app did not start/);
  assert.match(withoutNow, /alt="A: Type it, C: Tap"/);
  const nothing = versionsComment({ ...asked, clip: null, now: missing, versions: [{ ...version, ...missing }] }, AT);
  assert.match(nothing, /can't be compared yet[^]*There is no clip of the versions[^]*⚠️ A, Type it: The app did not start/);
  const onlyNow = versionsComment({ ...asked, versions: [{ ...version, ...missing }] }, AT);
  assert.match(onlyNow, /can't be compared yet[^]*alt="Now"/);
  for (const comment of [nothing, onlyNow]) assert.doesNotMatch(comment, /Answer with a letter/);
});
