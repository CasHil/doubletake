import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn, memoryStore } from '../demo/app.ts';
import { fakeGitHub, fakePr, type FakePr } from '../demo/github.ts';
import { passing } from '../demo/results.ts';
import { card as cardSchema } from '../shared/card.ts';
import { approvalOf, promiseOf } from './approval.ts';
import { approvalKey, cardFor, openPrs, sentBackKey, summaryOf } from './feed.ts';

const target = { repo: 'acme/site', number: 7 };
const take = (held: boolean | null, clip: string | null) => ({ held, clip, error: null });
const criterion = (extra: object = {}): object => ({
  n: 1, title: 'Copied', path: '/', options: { phone: true, locale: 'nl' }, steps: [], verdict: 'pass', reason: null,
  before: take(false, '1-before.webm'), after: take(true, '1-after.webm'), ...extra,
});

async function cardOf(pr: Partial<FakePr>, settings: object = {}, withoutDoubletake: string[] = []) {
  const fake = fakeGitHub({ prs: [fakePr({ ...target, results: passing([criterion()]), ...pr })], withoutDoubletake });
  const card = await cardFor(appOn(fake, settings), target);
  return cardSchema.parse(card);
}

const proof = (verdict: string): object => passing([criterion({ verdict })]);

const stateOf = async (pr: Partial<FakePr>, settings: object = {}, without: string[] = []) => {
  const { state, why } = await cardOf(pr, settings, without);
  return `${state}: ${why}`;
};

await test('a card shows both takes of each criterion, from this app only', async () => {
  const { proof: shown, state } = await cardOf({});
  assert.equal(state, 'ready');
  assert.equal(shown.verdict, 'pass');
  assert.deepEqual(shown.criteria[0]?.options, ['phone', 'nl']);
  assert.match(shown.criteria[0]?.before?.clip ?? '', /^\/clips\/acme\/site\/pr-7\/[0-9a-f]{7}\/1-before\.webm\?[0-9a-f]{16}$/);
  const odd = await cardOf({ results: passing([criterion({ after: take(true, '../../secret.webm'), before: take(false, 'https://evil.example/x.webm') })]) });
  assert.equal(odd.proof.criteria[0]?.after?.clip, null);
  assert.equal(odd.proof.criteria[0]?.before?.clip, null);
});

const bothShown = async (stacked: string): Promise<unknown> => {
  const { proof: { criteria } } = await cardOf({ results: passing([{ ...criterion(), both: { sideBySide: '1-side-by-side.webp', stacked } }, criterion()]) });
  return criteria.map((shown) => shown.both?.replace(/[0-9a-f]{7}\/|\?.*/g, '') ?? null);
};

await test('a clip with both takes in it comes from this app only', async () => {
  assert.deepEqual(await bothShown('1-stacked.webp'), ['/clips/acme/site/pr-7/1-stacked.webp', null]);
  assert.deepEqual(await bothShown('https://evil.example/x.webp'), [null, null]);
});

await test('a changed page has its close-ups from this app only, and hidden characters in its words show', async () => {
  const page = {
    path: '/', options: {}, look: 'different', reason: null, before: 'b.png', after: 'a.png', moreSpots: 2,
    spots: [{ before: 'spot-before.png', after: 'https://evil.example/x.png', clip: 'https://evil.example/x.webp' }], words: [{ kind: 'added', text: 'safe\u202e' }],
  };
  const [shown] = (await cardOf({ results: passing([criterion()], { pages: [page] }) })).proof.pages;
  assert.match(shown?.spots[0]?.before ?? '', /^\/clips\/acme\/site\/pr-7\/[0-9a-f]{7}\/spot-before\.png\?[0-9a-f]{16}$/);
  assert.partialDeepStrictEqual(shown?.spots, [{ after: null, clip: null }]);
  assert.deepEqual([shown?.moreSpots, shown?.words], [2, [{ kind: 'added', text: 'safe\ufffd' }]]);
});

const changed = (path: string, text: string): object => ({ path, options: { phone: true, locale: 'nl' }, look: 'different', reason: null, before: 'b.png', after: 'a.png', spots: [{ before: 'b.png', after: 'a.png' }], words: [{ kind: 'added', text }] });

await test('a changed page names the clip that already shows its change', async () => {
  const { proof: { pages }, facts } = await cardOf({ results: passing([criterion({ steps: ['Then see "Copied"'] })], { pages: [changed('/', 'Copied'), changed('/about', 'Copied'), changed('/terms', 'New')] }) });
  assert.deepEqual(pages.map(({ watchedIn }) => watchedIn), [1, 1, null]);
  assert.equal(facts.find(({ label }) => label === '3 pages look different')?.detail, '/, /about, /terms. No new criterion covers /about, /terms');
});

await test('a criterion that ends differently has its pictures from this app only', async () => {
  const spots = [{ before: '1-end-spot-1-before.png', after: 'https://evil.example/x.png' }];
  const end = { look: 'different', reason: null, before: '1-end-before.png', after: '../x.png', spots, moreSpots: 1 };
  const { sha, seen, proof: { criteria } } = await cardOf({ results: passing([{ ...criterion(), end }, criterion()]) });
  const at = (name: string): string => `/clips/acme/site/pr-7/${sha.slice(0, 7)}/1-end-${name}?${seen.slice(0, 16)}`;
  assert.deepEqual(criteria.map((shown) => shown.end), [{ ...end, before: at('before.png'), after: null, spots: [{ before: at('spot-1-before.png'), after: null, clip: null }] }, null]);
});

await test('only a passing proof on a clean PR is ready', async () => {
  assert.equal(await stateOf({}), 'ready: Ready to merge');
  assert.equal(await stateOf({ results: passing() }), 'ready: Ready to merge');
  assert.match(await stateOf({ results: proof('fail') }), /^blocked: The proof fails/);
  assert.match(await stateOf({ results: proof('unchecked') }), /^blocked: Part of the proof/);
  assert.match(await stateOf({ results: passing([], { problems: ['too many criteria'] }) }), /^blocked/);
  assert.match(await stateOf({ results: { nonsense: true } }), /^blocked: The proof is damaged/);
  assert.match(await stateOf({ mergeStates: ['unstable'] }), /^blocked/);
  assert.match(await stateOf({ mergeStates: ['dirty'] }), /^blocked: It conflicts/);
  assert.match(await stateOf({ mergeStates: ['draft'] }), /^blocked/);
  assert.match(await stateOf({ mergeStates: ['blocked'] }), /^blocked/);
  assert.match(await stateOf({ mergeStates: ['something new'] }), /^waiting/);
  assert.match(await stateOf({ checks: 'failure' }), /^blocked: A check failed/);
  assert.match(await stateOf({ checks: null }), /^waiting: Checks are running/);
});

await test('a PR without proof is only ready when the settings allow it, and never while Doubletake still has to run', async () => {
  const none = { results: null };
  const allow = { mergeWithoutProof: true };
  assert.equal(await stateOf(none, {}, ['acme/site']), 'blocked: No proof on this PR');
  assert.equal(await stateOf(none, allow, ['acme/site']), 'ready: No proof on this PR, checks are green');
  assert.match(await stateOf({ ...none, checks: 'failure' }, allow, ['acme/site']), /^blocked/);
  assert.match(await stateOf({ ...none, checks: null }, allow, ['acme/site']), /^waiting/);
  assert.match(await stateOf(none, allow), /^blocked: Its checks are done, but there is no proof/);
  assert.match(await stateOf({ ...none, checks: null }, allow), /^waiting: No proof for this commit yet/);
  assert.match(await stateOf({ results: { nonsense: true } }, allow), /^blocked/);
});

await test('a PR on another open PR is stacked, and one on a plain branch says where it merges', async () => {
  const prs = [fakePr({ number: 6, head: 'low' }), fakePr({ ...target, base: 'low' }), fakePr({ number: 8, base: 'release' })];
  const app = appOn(fakeGitHub({ prs }));
  const [stacked, released] = await Promise.all([cardFor(app, target), cardFor(app, { ...target, number: 8 })]);
  assert.deepEqual([stacked?.onto, stacked?.into], ['low', null]);
  assert.deepEqual([released?.onto, released?.into], [null, 'release']);
});

await test('an approval or a send back only counts for the commit it was given on', async () => {
  const pr = fakePr(target);
  const store = memoryStore(new Map([[approvalKey(target), approvalOf({ sha: pr.sha, base: 'main', change: null, promise: await promiseOf(pr) })], [sentBackKey(target), 'an older commit']]));
  const card = await cardFor(appOn(fakeGitHub({ prs: [pr] }), {}, store), target);
  assert.deepEqual([card?.approved, card?.sentBack], [true, false]);
});

await test('a long list of open PRs is read to the end', async () => {
  const prs = Array.from({ length: 130 }, (_, i) => fakePr({ number: i + 1 }));
  assert.equal((await openPrs(appOn(fakeGitHub({ prs })))).length, 130);
});

await test('only open PRs in the configured repos are listed or read', async () => {
  const prs = [fakePr(target), fakePr({ number: 8, repo: 'acme/api' }), fakePr({ number: 9, state: 'closed' }), fakePr({ number: 1, repo: 'other/site' })];
  const app = appOn(fakeGitHub({ prs }), { show: { repos: ['acme/site'] } });
  assert.deepEqual(await openPrs(app), [target]);
  assert.equal(await cardFor(app, { repo: 'acme/api', number: 8 }), null);
  assert.equal(await cardFor(app, { ...target, number: 9 }), null);
});

await test('the summary is the first paragraph, as plain text', () => {
  const body = '## Summary\n\n<!-- hint -->\nThe **copy** button\nsays `Copied`, see [docs](https://x.example).\n\nMore.\n\n## Criteria\n\n1. x';
  assert.equal(summaryOf(body), 'The copy button says Copied, see docs.');
  assert.equal(summaryOf('Just a line.\n\n## Criteria\n1. x'), 'Just a line.');
  assert.equal(summaryOf('## Criteria\n1. x'), '');
  assert.equal(summaryOf(null), '');
  assert.equal(summaryOf('## Summary\nSay `<!-- doubletake: allow-more -->` here.\n\n<!-- x -->'), 'Say here.');
});

await test('a long summary gets a notice only with a limit set, and never blocks', async () => {
  const body = '## Summary\none two three four';
  assert.equal((await cardOf({ body })).notice, null);
  const limited = await cardOf({ body }, { summaryWordLimit: 3 });
  assert.equal(limited.notice, 'The summary is 4 words; the limit is 3.');
  assert.equal(limited.state, 'ready');
});

await test('a preview link is only kept when it is https', async () => {
  assert.equal((await cardOf({ results: passing([], { preview: 'https://pr-7.example.com' }) })).preview, 'https://pr-7.example.com');
  assert.equal((await cardOf({ results: passing([], { preview: 'javascript:alert(1)' }) })).preview, null);
});

await test('a PR that GitHub fails to answer for is missing, not closed', async () => {
  const app = appOn(fakeGitHub({ prs: [fakePr({ number: 8 })], failing: (call) => (call.endsWith('/pulls/8') ? 502 : null) }));
  await assert.rejects(cardFor(app, { repo: 'acme/site', number: 8 }), /GitHub answered 502 to #8/);
  assert.equal(await cardFor(app, { repo: 'acme/site', number: 999 }), null);
});
