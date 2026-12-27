import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn, memoryStore } from '../demo/app.ts';
import { fakeGitHub, fakePr, TOKEN_OWNER, type FakePr } from '../demo/github.ts';
import { passing } from '../demo/results.ts';
import { approvalOf, promiseOf } from './approval.ts';
import { cardFor, read, type App } from './feed.ts';
import { merge, mergeApproved } from './merge.ts';
import { sendBack } from './sendback.ts';
import type { Commit } from './proof.ts';

const pr = (number: number, extra: Partial<FakePr> = {}): FakePr => fakePr({ number, results: passing(), ...extra });
const at = ({ repo, number, sha, base }: FakePr): Commit & { base: string } => ({ repo, number, sha, base });

function setup(prs: FakePr[], settings: object = {}, failing?: (call: string) => number | null) {
  const fake = fakeGitHub({ prs, ...(failing && { failing }) });
  const kept = new Map<string, string>();
  const app = appOn(fake, settings, memoryStore(kept));
  return { app, kept, calls: () => fake.writes.map(({ call }) => call.replace('/repos/acme/site', '')), writes: fake.writes };
}

await test('a merge sends the exact commit and the chosen method, then deletes the branch', async () => {
  const seven = pr(7, { head: 'feat/copy' });
  const { app, writes, calls } = setup([seven], { mergeMethod: 'squash' });
  assert.deepEqual(await merge(app, at(seven)), { ok: true, message: 'Merged #7.' });
  assert.deepEqual(writes[0]?.body, { sha: seven.sha, merge_method: 'squash' });
  assert.deepEqual(calls(), ['PUT /pulls/7/merge', 'DELETE /git/refs/heads/feat/copy']);
});

await test('the server refuses anything the card could not merge, and writes nothing', async () => {
  const cases: [Partial<FakePr>, RegExp][] = [
    [{ results: passing([], { problems: ['x'] }) }, /The proof fails/],
    [{ checks: 'failure' }, /A check failed/],
  ];
  for (const [extra, why] of cases) {
    const seven = pr(7, extra);
    const { app, writes } = setup([seven]);
    const outcome = await merge(app, at(seven));
    assert.equal(outcome.ok, false);
    assert.match(outcome.message, why);
    assert.deepEqual(writes, []);
  }
});

await test('a commit pushed after the card was shown is never merged', async () => {
  const { app, writes } = setup([pr(7)]);
  assert.deepEqual(await merge(app, { repo: 'acme/site', number: 7, sha: 'older', base: 'main' }), { ok: false, stale: true, message: '#7 got new commits since you saw it.' });
  assert.equal((await merge(app, { repo: 'other/site', number: 7, sha: 'x', base: 'main' })).stale, true);
  assert.deepEqual(writes, []);
});

await test('a description or recording that changed after the card was shown is never merged', async () => {
  const seven = pr(7);
  const { app, writes } = setup([seven]);
  const seen = (await cardFor(app, seven))?.seen ?? '';
  seven.body = 'Another promise.';
  assert.deepEqual(await merge(app, { ...at(seven), seen }), { ok: false, stale: true, message: 'The description or the proof of #7 changed since you saw it.' });
  const between = (await cardFor(app, seven))?.seen ?? '';
  seven.recording = 'second';
  assert.equal((await merge(app, { ...at(seven), seen: between })).stale, true);
  assert.deepEqual(writes, []);
  const now = (await cardFor(app, seven))?.seen ?? '';
  assert.equal((await merge(app, { ...at(seven), seen: now })).ok, true);
});

await test('a new description ends an approval that waits, and a new recording does not', async () => {
  const [seven, eight] = [pr(7, { checks: null }), pr(8, { checks: null })];
  const { app } = setup([seven, eight]);
  for (const one of [seven, eight]) assert.equal((await merge(app, at(one))).ok, true);
  Object.assign(seven, { checks: 'success', body: 'Another promise.' });
  Object.assign(eight, { checks: 'success', recording: 'second' });
  const cards = (await Promise.all([seven, eight].map((one) => cardFor(app, one)))).filter((card) => card !== null);
  assert.deepEqual(cards.map(({ approved }) => approved), [false, true]);
  assert.deepEqual(await mergeApproved(app, cards.map((card) => ({ ...card, approved: true }))), [{ ok: true, message: 'Merged #8.' }]);
});

await test('a branch stays when another PR needs it, or when that is unknown', async () => {
  const twice = setup([pr(7, { head: 'fix' }), pr(8, { head: 'fix', base: 'release' })]);
  assert.equal((await merge(twice.app, at(pr(7)))).ok, true);
  assert.deepEqual(twice.calls(), ['PUT /pulls/7/merge']);
  const unknown = setup([pr(7, { head: 'low' }), pr(8, { base: 'low' })], {}, (call) => (call.includes('base=low') ? 502 : null));
  assert.equal((await merge(unknown.app, at(pr(7)))).message, 'Merged #7.');
  assert.deepEqual(unknown.calls(), ['PUT /pulls/7/merge']);
});

await test('an approved PR that GitHub refuses to merge comes back', async () => {
  const seven = pr(7, { checks: null });
  const { app, kept } = setup([seven], {}, (call) => (call.startsWith('PUT') ? 405 : null));
  assert.match((await merge(app, at(seven))).message, /^Approved #7/);
  seven.checks = 'success';
  const card = await cardFor(app, seven);
  assert.ok(card?.approved);
  assert.deepEqual(await mergeApproved(app, [card]), [{ ok: false, message: "GitHub didn't merge #7. Refused.", refused: { why: 'Refused.', url: 'https://github.com/acme/site/pull/7' } }]);
  assert.equal(kept.has('approved:acme/site#7'), false);
  assert.equal((await cardFor(app, seven))?.place, 'ready');
});

await test('a merge of yours that GitHub refuses can be tried again as it is, also with an older approval', async () => {
  const seven = pr(7, { checks: null });
  const { app } = setup([seven], {}, (call) => (call.startsWith('PUT') ? 405 : null));
  const card = async () => (await cardFor(app, seven)) ?? assert.fail('no card');
  assert.match((await merge(app, at(seven))).message, /^Approved #7/);
  Object.assign(seven, { checks: 'success', body: 'Another promise.' });
  const { seen } = await card();
  for (const round of [1, 2]) {
    assert.equal((await merge(app, { ...at(seven), seen })).refused?.why, 'Refused.', `round ${round}`);
    const { cameBack, approved, seen: now } = await card();
    assert.deepEqual({ cameBack, approved, now }, { cameBack: true, approved: false, now: seen });
  }
});

await test('an approved PR whose review GitHub refuses comes back too, unless GitHub only fails for now', async () => {
  for (const [status, left] of [[422, false], [502, true]] as const) {
    const seven = pr(7, { checks: null, mergeStates: ['blocked'], reviewers: [TOKEN_OWNER] });
    const { app, kept } = setup([seven], {}, (call) => (call.endsWith('/reviews') && call.startsWith('POST') ? status : null));
    assert.match((await merge(app, at(seven))).message, /^Approved #7/);
    seven.checks = 'success';
    const card = await cardFor(app, seven);
    assert.ok(card?.approved);
    assert.equal((await mergeApproved(app, [card]))[0]?.ok, false);
    assert.equal(kept.has('approved:acme/site#7'), left);
  }
});

await test('an approval stays when your review went through and another rule still blocks the merge', async () => {
  const seven = pr(7, { checks: null, mergeStates: ['blocked'], reviewers: [TOKEN_OWNER] });
  let blocks = true;
  const { app, kept } = setup([seven], {}, (call) => (blocks && call.startsWith('PUT') ? 405 : null));
  assert.match((await merge(app, at(seven))).message, /^Approved #7/);
  seven.checks = 'success';
  const card = await cardFor(app, seven);
  assert.ok(card?.approved);
  assert.equal((await mergeApproved(app, [card]))[0]?.ok, false);
  assert.equal(kept.has('approved:acme/site#7'), true);
  assert.equal((await cardFor(app, seven))?.place, 'hidden');
  blocks = false;
  Object.assign(seven, { mergeStates: ['clean'], reviewers: [] });
  assert.equal((await mergeApproved(app, [card]))[0]?.message, 'Merged #7.');
});

await test('a check that only shows after your review still stops the merge', async () => {
  const seven = pr(7, { mergeStates: ['blocked', 'unknown', 'unstable'], reviewers: [TOKEN_OWNER] });
  const { app, calls } = setup([seven]);
  const outcome = await merge(app, at(seven));
  assert.match(outcome.refused?.why ?? '', /^A check outside GitHub Actions didn't pass/);
  assert.deepEqual(calls(), ['POST /pulls/7/reviews']);
});

await test('a waiting approval stays when a check only shows after your review, and merges once it passes', async () => {
  const seven = pr(7, { checks: null, mergeStates: ['blocked'], reviewers: [TOKEN_OWNER] });
  const { app } = setup([seven]);
  await merge(app, at(seven));
  Object.assign(seven, { checks: 'success', mergeStates: ['blocked', 'blocked', 'blocked', 'unstable'] });
  const card = await cardFor(app, seven);
  assert.ok(card?.approved);
  assert.match((await mergeApproved(app, [card]))[0]?.message ?? '', /A check outside GitHub Actions/);
  assert.equal((await cardFor(app, seven))?.approved, true);
  Object.assign(seven, { mergeStates: ['clean'], reviewers: [] });
  assert.equal((await mergeApproved(app, [card]))[0]?.message, 'Merged #7.');
});

await test('nothing merges after your review while GitHub is still working out if it can', async () => {
  const seven = pr(7, { mergeStates: ['blocked', 'unknown'], reviewers: [TOKEN_OWNER] });
  const { app, calls } = setup([seven]);
  assert.match((await merge(app, at(seven))).message, /^Approved #7/);
  assert.deepEqual(calls(), ['POST /pulls/7/reviews']);
  Object.assign(seven, { mergeStates: ['clean'], reviewers: [] });
  const card = await cardFor(app, seven);
  assert.ok(card);
  assert.equal((await mergeApproved(app, [card]))[0]?.message, 'Merged #7.');
});

await test('a merge also gives the review a branch rule asks of you, on the exact commit', async () => {
  const seven = pr(7, { mergeStates: ['blocked'], reviewers: [TOKEN_OWNER] });
  const { app, writes, calls } = setup([seven], { deleteMergedBranch: false });
  assert.equal((await cardFor(app, seven))?.state, 'ready');
  assert.deepEqual(await merge(app, at(seven)), { ok: true, message: 'Merged #7.' });
  assert.deepEqual(calls(), ['POST /pulls/7/reviews', 'PUT /pulls/7/merge']);
  assert.deepEqual(writes[0]?.body, { commit_id: seven.sha, event: 'APPROVE' });
});

const blockedState = async (extra: Partial<FakePr>) => (await cardFor(setup([pr(7, { mergeStates: ['blocked'], ...extra })]).app, pr(7)))?.state;

await test('a dismissed review of yours is asked again, and nobody asks for a first one', async () => {
  assert.equal(await blockedState({ dismissed: true }), 'ready');
  assert.equal(await blockedState({}), 'blocked');
  assert.equal(await blockedState({ dismissed: true, reviewers: ['colleague'] }), 'blocked');
});

await test("a review someone else has to give isn't given for them", async () => {
  for (const asked of [{ reviewers: ['colleague'] }, { reviewers: [TOKEN_OWNER, 'colleague'] }, { reviewers: [TOKEN_OWNER], teams: ['docs'] }]) {
    const seven = pr(7, { mergeStates: ['blocked'], ...asked });
    const { app, writes } = setup([seven]);
    assert.equal((await cardFor(app, seven))?.state, 'blocked');
    await merge(app, at(seven));
    assert.deepEqual(writes, []);
  }
});

await test('a branch stays when the settings say so, or when it lives in a fork', async () => {
  const kept = setup([pr(7)], { deleteMergedBranch: false });
  await merge(kept.app, at(pr(7)));
  assert.deepEqual(kept.calls(), ['PUT /pulls/7/merge']);
  const fork = setup([pr(7, { fork: true, head: 'release' }), pr(8, { base: 'release' })]);
  await merge(fork.app, at(pr(7)));
  assert.deepEqual(fork.calls(), ['PUT /pulls/7/merge']);
});

const stack = (extra: Partial<FakePr> = {}): FakePr[] => [pr(6, { head: 'low' }), pr(7, { head: 'mid', base: 'low', ...extra }), pr(8, { head: 'top', base: 'mid' })];

async function approveAbove(app: App, prs: FakePr[]): Promise<void> {
  for (const one of prs.slice(1)) assert.match((await merge(app, at(one))).message, /^Approved #\d+\. It merges after the PR below it\.$/);
}

await test('a stacked PR is approved, not merged into the branch below', async () => {
  const prs = stack();
  const { app, writes, kept } = setup(prs);
  await approveAbove(app, prs);
  assert.deepEqual(writes, []);
  assert.equal(kept.get('approved:acme/site#7'), approvalOf({ sha: prs[1]?.sha ?? '', base: 'low', change: null, promise: await promiseOf(pr(7)) }));
  assert.equal((await cardFor(app, { repo: 'acme/site', number: 7 }))?.approved, true);
});

await test('merging the bottom moves the next PR to main before deleting the branch, then merges up the stack', async () => {
  const prs = stack({ mergeStates: ['clean', 'unknown', 'clean'] });
  const { app, calls, kept } = setup(prs);
  await approveAbove(app, prs);
  assert.equal((await merge(app, at(pr(6)))).message, 'Merged #6, then #7, then #8.');
  assert.deepEqual(calls(), [
    'PUT /pulls/6/merge', 'PATCH /pulls/7', 'DELETE /git/refs/heads/low',
    'PUT /pulls/7/merge', 'PATCH /pulls/8', 'DELETE /git/refs/heads/mid',
    'PUT /pulls/8/merge', 'DELETE /git/refs/heads/top',
  ]);
  assert.equal(kept.size, 0);
});

await test('an approved PR that got new commits or fails now waits for you', async () => {
  const prs = stack();
  const { app, kept, calls } = setup(prs);
  kept.set('approved:acme/site#7', approvalOf({ sha: 'older', base: 'low', change: null, promise: await promiseOf(pr(7)) }));
  assert.equal((await merge(app, at(pr(6)))).message, 'Merged #6.');
  assert.ok(!calls().includes('PUT /pulls/7/merge'));
});

const edited = (patch: string): Pick<FakePr, 'files'> => ({ files: [{ filename: 'src/page.ts', status: 'modified', patch }] });
const LINE = '-old\n+new';
const since = (sha: string, ...parents: string[]): Pick<FakePr, 'commits'> => ({ commits: [{ sha: 'older', parents: ['x'] }, { sha, parents }] });

await test('checks that start again while you look at a text change are not a change', async () => {
  const seven = pr(7, { files: [{ filename: 'docs/returns.md', status: 'modified', changes: 2, patch: `@@ -1,2 +1,2 @@\n${LINE}` }], results: null });
  const { app } = setup([seven]);
  const card = await cardFor(app, seven);
  assert.equal(card?.proof.kind, 'text');
  seven.checks = null;
  assert.match((await merge(app, { ...at(seven), seen: card.seen })).message, /^Approved #7/);
  seven.checks = 'success';
  assert.equal((await cardFor(app, seven))?.approved, true);
});

async function approvedAt(sha: string, base = 'main') {
  const { app, kept, calls } = setup([]);
  const change = (await read(appOn(fakeGitHub({ prs: [pr(8, edited(`@@ -1,2 +1,2 @@ top\n${LINE}`))] })), pr(8)))?.change ?? null;
  kept.set('approved:acme/site#8', approvalOf({ sha, base, change, promise: await promiseOf(pr(8)) }));
  const now = (extra: Partial<FakePr>, settings = {}) => appOn(fakeGitHub({ prs: [pr(8, extra)] }), settings, app.store);
  return { now, kept, calls, approved: async (extra: Partial<FakePr>) => (await cardFor(now(extra), pr(8)))?.approved };
}

await test('an approval stays when a PR only merged in its base, and ends when anything else changed', async () => {
  const { approved } = await approvedAt('older');
  const shifted = edited(`@@ -9,2 +9,2 @@ moved\n${LINE}`);
  assert.equal(await approved({ ...shifted, ...since(pr(8).sha, 'older', 'main') }), true);
  assert.equal(await approved({ ...shifted, ...since(pr(8).sha, 'older') }), false);
  assert.equal(await approved(shifted), false);
  assert.equal(await approved({ ...edited(`@@ -1,2 +1,2 @@ top\n${LINE}er`), ...since(pr(8).sha, 'older', 'main') }), false);
  assert.equal(await approved({ files: null, ...since(pr(8).sha, 'older', 'main') }), false);
});

await test('an approval of a new commit waits for checks that passed on it, and never counts missing ones', async () => {
  const { now, approved } = await approvedAt('older');
  const same = { ...edited(`@@ -1,2 +1,2 @@ top\n${LINE}`), ...since(pr(8).sha, 'older', 'main'), results: null };
  const fake = fakeGitHub({ prs: [pr(8, same)], withoutDoubletake: ['acme/site'] });
  const unchecked = appOn({ ...fake, fetcher: async (url, init) => (url.includes('/actions/runs') ? Response.json({ workflow_runs: [] }) : fake.fetcher(url, init)) }, { mergeWithoutProof: true }, now({}).store);
  const card = await cardFor(unchecked, pr(8));
  assert.deepEqual([card?.state, card?.approved], ['ready', false]);
  assert.ok(card);
  assert.deepEqual(await mergeApproved(unchecked, [{ ...card, approved: true }]), []);
  assert.equal(await approved(same), true);
});

await test('pointing an approved PR at another branch ends the approval when that adds changes', async () => {
  const { approved } = await approvedAt(pr(8).sha, 'low');
  assert.equal(await approved(edited(`@@ -1,2 +1,2 @@ top\n${LINE}`)), true);
  assert.equal(await approved(edited(`@@ -1,2 +1,3 @@ top\n${LINE}\n+from below`)), false);
});

await test('an approval does not move along when the PR below was rewritten after it', async () => {
  const prs = stack({ behind: 1 });
  const { app, calls } = setup(prs);
  await approveAbove(app, prs.slice(0, 2));
  assert.equal((await merge(app, at(pr(6)))).message, 'Merged #6.');
  assert.ok(calls().includes('PATCH /pulls/7'));
  assert.equal((await cardFor(app, pr(7)))?.approved, false);
});

await test('a PR that points at another branch than the card showed is not merged', async () => {
  const { app, writes } = setup([pr(7)]);
  assert.deepEqual(await merge(app, { ...at(pr(7)), base: 'low' }), { ok: false, stale: true, message: '#7 now merges into main, not low.' });
  assert.deepEqual(writes, []);
});

await test('sending a PR back ends its approval', async () => {
  const { now, kept } = await approvedAt(pr(8).sha);
  assert.equal((await sendBack(now({}), at(pr(8)), 'Not like this')).ok, true);
  assert.equal(kept.has('approved:acme/site#8'), false);
});

await test('a push while you approve is never approved with it', async () => {
  const eight = pr(8, { checks: null });
  const fake = fakeGitHub({ prs: [eight] });
  const kept = new Map<string, string>();
  const app = appOn({ ...fake, fetcher: async (url, init) => {
    const answer = await fake.fetcher(url, init);
    if (url.includes('/files')) eight.sha = 'f'.repeat(40);
    return answer;
  } }, {}, memoryStore(kept));
  assert.equal((await merge(app, at(pr(8)))).stale, true);
  assert.equal(kept.size, 0);
});

await test('a stacked PR that merged in its base still merges after the one below it', async () => {
  const prs = stack(edited(`@@ -1 +1 @@\n${LINE}`));
  const { app, calls } = setup(prs);
  await approveAbove(app, prs.slice(0, 2));
  const [, seven] = prs;
  Object.assign(seven ?? {}, { sha: 'f'.repeat(40), commits: [{ sha: seven?.sha, parents: ['x'] }, { sha: 'f'.repeat(40), parents: ['x', 'y'] }] });
  assert.equal((await merge(app, at(pr(6)))).message, 'Merged #6, then #7.');
  assert.ok(calls().includes('PUT /pulls/7/merge'));
});

await test('approving a PR whose checks started again keeps the approval until they are done', async () => {
  const seven = pr(7, { checks: null });
  const { app, calls } = setup([seven]);
  assert.deepEqual(await merge(app, at(seven)), { ok: true, message: 'Approved #7. It merges once its checks are done.' });
  seven.checks = 'success';
  const card = await cardFor(app, seven);
  assert.ok(card?.approved);
  assert.equal((await mergeApproved(app, [card]))[0]?.message, 'Merged #7.');
  assert.ok(calls().includes('PUT /pulls/7/merge'));
});

await test('approved PRs that were not ready in time merge on the next notify run, bottom ones only', async () => {
  const prs = [pr(7), pr(8, { head: 'low' }), pr(9, { base: 'low' }), pr(10, { checks: null })];
  const { app, kept, calls } = setup(prs);
  for (const one of prs.filter(({ number }) => number !== 8)) kept.set(`approved:acme/site#${one.number}`, approvalOf({ sha: one.sha, base: one.base, change: null, promise: await promiseOf(one) }));
  const cards = await Promise.all(prs.map((one) => cardFor(app, one)));
  assert.deepEqual((await mergeApproved(app, cards.filter((card) => card !== null))).map(({ message }) => message), ['Merged #7.']);
  assert.ok(!calls().includes('PUT /pulls/9/merge'));
});

await test('a merge GitHub refuses is reported with its reason and a link to it', async () => {
  const seven = pr(7);
  const fake = fakeGitHub({ prs: [seven] });
  const answers = [Response.json({ message: 'Merge commits are not allowed on this repository.' }, { status: 405 }), Response.json({ message: 'Resource not accessible by personal access token' }, { status: 403, headers: { 'x-accepted-github-permissions': 'contents=write' } })];
  const app = appOn({ ...fake, fetcher: async (url, init) => (init?.method === 'PUT' ? (answers.shift() ?? new Response()) : fake.fetcher(url, init)) });
  const url = 'https://github.com/acme/site/pull/7';
  assert.deepEqual(await merge(app, at(seven)), { ok: false, message: "GitHub didn't merge #7. Merge commits are not allowed on this repository.", refused: { why: 'Merge commits are not allowed on this repository.', url } });
  assert.deepEqual(await merge(app, at(seven)), { ok: false, message: "GitHub didn't merge #7. The app's token isn't allowed to. It needs at least contents=write.", refused: { why: "The app's token isn't allowed to. It needs at least contents=write.", url } });
});
