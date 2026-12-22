import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn, memoryStore } from '../demo/app.ts';
import { fakeGitHub, fakePr, passing, type FakePr } from '../demo/github.ts';
import { cardFor, read, type App } from './feed.ts';
import { merge, mergeApproved } from './merge.ts';
import type { Commit } from './proof.ts';

const pr = (number: number, extra: Partial<FakePr> = {}): FakePr => fakePr({ number, results: passing(), ...extra });
const at = ({ repo, number, sha }: FakePr): Commit => ({ repo, number, sha });

function setup(prs: FakePr[], settings: object = {}) {
  const fake = fakeGitHub({ prs });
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
  assert.deepEqual(await merge(app, { repo: 'acme/site', number: 7, sha: 'older' }), { ok: false, stale: true, message: '#7 got new commits since you saw it.' });
  assert.equal((await merge(app, { repo: 'other/site', number: 7, sha: 'x' })).stale, true);
  assert.deepEqual(writes, []);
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
  assert.equal(kept.get('approved:acme/site#7'), prs[1]?.sha);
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
  kept.set('approved:acme/site#7', 'older');
  assert.equal((await merge(app, at(pr(6)))).message, 'Merged #6.');
  assert.ok(!calls().includes('PUT /pulls/7/merge'));
});

const edited = (patch: string): Pick<FakePr, 'files'> => ({ files: [{ filename: 'src/page.ts', status: 'modified', patch }] });

await test('an approval stays when a PR only took in its base, and ends when its own change differs', async () => {
  const eight = pr(8, edited('@@ -1,2 +1,2 @@ top\n-old\n+new'));
  const { app, kept } = setup([eight]);
  kept.set('approved:acme/site#8', `older ${(await read(app, eight))?.change}`);
  const approved = async (now: Partial<FakePr>): Promise<boolean | undefined> => (await cardFor(appOn(fakeGitHub({ prs: [pr(8, now)] }), {}, app.store), eight))?.approved;
  assert.equal(await approved(edited('@@ -9,2 +9,2 @@ moved\n-old\n+new')), true);
  assert.equal(await approved(edited('@@ -1,2 +1,2 @@ top\n-old\n+newer')), false);
  assert.equal(await approved({ files: null }), false);
});

await test('a stacked PR that took in its base still merges after the one below it', async () => {
  const prs = stack({ ...edited('@@ -1 +1 @@\n+new') });
  const { app, calls } = setup(prs);
  await approveAbove(app, prs.slice(0, 2));
  Object.assign(prs[1] ?? {}, { sha: 'f'.repeat(40) });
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
  for (const one of prs.filter(({ number }) => number !== 8)) kept.set(`approved:acme/site#${one.number}`, one.sha);
  const cards = await Promise.all(prs.map((one) => cardFor(app, one)));
  assert.deepEqual((await mergeApproved(app, cards.filter((card) => card !== null))).map(({ message }) => message), ['Merged #7.']);
  assert.ok(!calls().includes('PUT /pulls/9/merge'));
});

await test('a merge GitHub refuses is reported with its reason', async () => {
  const seven = pr(7);
  const fake = fakeGitHub({ prs: [seven] });
  const app = appOn({ ...fake, fetcher: async (url, init) => (init?.method === 'PUT' ? Response.json({ message: 'Merge commits are not allowed on this repository.' }, { status: 405 }) : fake.fetcher(url, init)) });
  assert.deepEqual(await merge(app, at(seven)), { ok: false, message: 'Merge commits are not allowed on this repository.' });
});
