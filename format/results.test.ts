import test from 'node:test';
import assert from 'node:assert/strict';
import { alsoDifferent, FORMAT_VERSION, judge, overall, results, type Results, type Take, type Verdict } from './results.ts';

const played = (held: boolean | null, error: string | null = null): Take => ({ clip: null, held, error });

function criterion(verdict: Verdict): Results['criteria'][number] {
  return { n: 1, title: 'A', path: '/', options: {}, steps: [], before: null, after: null, both: null, end: null, verdict, reason: null };
}

const run = (verdicts: Verdict[], problems: string[] = [], none: string | null = null): Verdict => overall({ problems, none, criteria: verdicts.map(criterion), pages: [] });

await test('a criterion passes only when it fails on the base branch and holds on this one', () => {
  assert.equal(judge(played(false), played(true), false).verdict, 'pass');
  assert.match(judge(played(true), played(true), false).reason ?? '', /Already holds/);
  assert.deepEqual(judge(played(false), played(false, 'Expected to see "x"'), false), { verdict: 'fail', reason: 'Expected to see "x"' });
});

await test('a take that could not run is unchecked, never a pass', () => {
  assert.equal(judge(played(null), played(true), false).verdict, 'unchecked');
  assert.equal(judge(null, played(true), false).verdict, 'unchecked');
  assert.equal(judge(played(false), played(null, 'The app did not start.'), false).reason, 'The app did not start.');
  assert.equal(judge(played(false), null, true).verdict, 'unchecked');
});

await test('a kept criterion only has to hold on this branch', () => {
  assert.equal(judge(played(true), played(true), true).verdict, 'pass');
  assert.equal(judge(null, played(true), true).verdict, 'pass');
});

await test('what held before the change and fails after it is called broken, and nothing else is', () => {
  const broken = { verdict: 'fail', reason: 'Worked before this change, broken now: "€80" isn\'t on the page.' };
  const after = played(false, '"€80" isn\'t on the page.');
  for (const kept of [true, false]) {
    assert.deepEqual(judge(played(true), after, kept), broken);
    for (const before of [played(false), played(null), null]) assert.equal(judge(before, after, kept).reason, after.error);
  }
});

await test('one failure or problem fails the PR, and one unchecked criterion keeps it from passing', () => {
  assert.equal(run(['pass', 'pass']), 'pass');
  assert.equal(run(['pass', 'unchecked']), 'unchecked');
  assert.equal(run(['unchecked', 'fail']), 'fail');
  assert.equal(run(['pass'], ['split the PR']), 'fail');
  assert.equal(run([]), 'fail');
  assert.equal(run([], [], 'only CI changes'), 'pass');
});

const page = (look: Results['pages'][number]['look']) => ({ path: '/', options: {}, look, reason: null, before: null, after: null, spots: [], moreSpots: 0, words: [] });

await test('a description that says nothing visible changes only passes when every compared page looks the same', () => {
  const none = { problems: [], none: 'only CI changes', criteria: [] };
  assert.equal(overall({ ...none, pages: [page('same')] }), 'pass');
  assert.equal(overall({ ...none, pages: [page('same'), page('unchecked')] }), 'unchecked');
  assert.equal(overall({ ...none, pages: [page('different')] }), 'unchecked');
});

const found = (criteria: Results['criteria'], pages: Results['pages']): [string[], number] => {
  const also = alsoDifferent({ criteria, pages });
  return [also.pages.map(({ path }) => path), also.criteria.length];
};

await test('a change counts as also different unless a new criterion is about that page', () => {
  const end = { ...page('different'), look: 'different' as const };
  const [fresh, kept] = [criterion('pass'), { ...criterion('pass'), options: { kept: true } }];
  const other = { ...page('different'), path: '/other' };
  assert.deepEqual(found([fresh], [page('different'), other, page('same'), page('unchecked')]), [['/other'], 0]);
  assert.deepEqual(found([kept], [page('different')]), [['/'], 0]);
  assert.deepEqual(found([{ ...fresh, verdict: 'fail' }], [page('different')]), [[], 0]);
  assert.deepEqual(found([{ ...kept, end }, { ...kept, end: { ...end, look: 'same' } }], []), [[], 1]);
  assert.deepEqual(found([fresh, { ...kept, end }], []), [[], 0]);
});

const go = (...steps: string[]) => ({ ...criterion('pass'), steps });

await test('a page opened by a go to step of a new criterion is covered, but not one opened by a kept criterion', () => {
  const pricing = { ...page('different'), path: '/pricing' };
  assert.deepEqual(found([go('go to "/pricing"', 'see "New price"')], [pricing]), [[], 0]);
  assert.deepEqual(found([go('go to the page "/pricing"')], [pricing]), [[], 0]);
  assert.deepEqual(found([{ ...go('go to "/pricing"'), options: { kept: true } }], [pricing]), [['/pricing'], 0]);
});

await test('the end of a kept criterion belongs to the page it opened last', () => {
  const end = { ...page('different'), look: 'different' as const };
  const keptEnd = (...steps: string[]) => ({ ...go(...steps), options: { kept: true }, end });
  const pricing = { ...criterion('pass'), path: '/pricing' };
  assert.deepEqual(found([criterion('pass'), keptEnd('go to "/settings"', 'see "Save"')], []), [[], 1]);
  assert.deepEqual(found([pricing, keptEnd('go to "/pricing"', 'click "Menu"')], []), [[], 0]);
  assert.deepEqual(found([pricing, keptEnd('go to "/pricing"', 'go to "/"')], []), [[], 1]);
});

const on = (path: string) => ({ ...criterion('pass'), path });
const at = (path: string) => ({ ...page('different'), path });

await test('a place on a page counts as that page, but a route after # is a page of its own', () => {
  assert.deepEqual(found([on('/#contact')], [at('/')]), [[], 0]);
  assert.deepEqual(found([on('/')], [at('/#contact')]), [[], 0]);
  assert.deepEqual(found([on('/')], [at('/#/pricing')]), [['/#/pricing'], 0]);
});

await test('results from another format version are refused', () => {
  const valid = { version: FORMAT_VERSION, sha: 'a', baseSha: null, preview: null, problems: [], none: null, criteria: [criterion('pass')], pages: [] };
  assert.equal(results.safeParse(valid).success, true);
  assert.equal(results.safeParse({ ...valid, version: FORMAT_VERSION + 1 }).success, false);
  assert.equal(results.safeParse({ ...valid, version: 1 }).success, false);
});

await test('results from version 2 can still be read, without the changed places', () => {
  const { spots: _spots, moreSpots: _moreSpots, words: _words, ...old } = page('different');
  const read = results.parse({ version: 2, sha: 'a', baseSha: null, preview: null, problems: [], none: null, criteria: [], pages: [old] });
  assert.deepEqual(read.pages, [page('different')]);
});

await test('results from version 3 can still be read, without how the criteria end', () => {
  const { end: _end, ...old } = criterion('pass');
  const read = results.parse({ version: 3, sha: 'a', baseSha: null, preview: null, problems: [], none: null, criteria: [old], pages: [] });
  assert.deepEqual(read.criteria, [criterion('pass')]);
});

await test('results from version 5 can still be read, with pictures but no clip of a changed place', () => {
  const changed = { path: '/', options: {}, look: 'different', reason: null, before: 'b.png', after: 'a.png', spots: [{ before: 'c.png', after: 'd.png' }], moreSpots: 0, words: [] };
  const read = results.parse({ version: 5, sha: 'a', baseSha: null, preview: null, problems: [], none: null, criteria: [], pages: [changed] });
  assert.deepEqual(read.pages[0]?.spots, [{ before: 'c.png', after: 'd.png' }]);
});

await test('results from version 4 can still be read, with a clip of its own for each side', () => {
  const { both: _both, ...old } = criterion('pass');
  const read = results.parse({ version: 4, sha: 'a', baseSha: null, preview: null, problems: [], none: null, criteria: [old], pages: [] });
  assert.deepEqual(read.criteria, [criterion('pass')]);
});
