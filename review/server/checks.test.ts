import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn } from '../demo/app.ts';
import { fakeGitHub, fakePr, TOKEN_OWNER, type FakePr } from '../demo/github.ts';
import { looksTheSame } from '../demo/results.ts';
import { checksOf } from './checks.ts';
import { cardFor } from './feed.ts';
import { withOutside } from './outside-checks.ts';

const target = { repo: 'acme/cli', number: 7 };
const settings = { proofChecks: { 'Acme/cli': ['compare', 'wasm'] } };

async function shownFor(pr: Partial<FakePr>, extra: object = settings) {
  const card = await cardFor(appOn(fakeGitHub({ prs: [fakePr({ ...target, ...pr })], withoutDoubletake: pr.results ? [] : [target.repo] }), extra), target);
  assert.ok(card);
  return { kind: card.proof.kind, state: card.state, note: card.proof.note };
}

await test('a named check that passed is the proof, also when it runs as a matrix', async () => {
  const jobs = { 'compare (arm64)': 'success', lint: 'success', wasm: 'skipped' };
  assert.deepEqual(await shownFor({ jobs }), { kind: 'checks', state: 'ready', note: 'compare' });
});

await test('checks that are the proof are not repeated in the list above it', async () => {
  const app = appOn(fakeGitHub({ prs: [fakePr({ ...target, jobs: { compare: 'success' } })], withoutDoubletake: [target.repo] }), settings);
  const card = await cardFor(app, target);
  assert.deepEqual(card?.facts.map(({ label }) => label), ['Up to date with main', 'No sensitive files', 'Changes code, but no tests']);
});

await test('without a named check that ran, there is no proof', async () => {
  const none = { kind: 'none', state: 'blocked', note: null };
  assert.deepEqual(await shownFor({ jobs: { lint: 'success', compare: 'skipped', 'compare-docs': 'success' } }), none);
  assert.deepEqual(await shownFor({ jobs: { compare: 'success' } }, {}), none);
});

await test('checks that were all skipped are not called passed', async () => {
  const app = appOn(fakeGitHub({ prs: [fakePr({ ...target, checks: 'skipped', results: looksTheSame() })] }));
  const card = await cardFor(app, target);
  assert.equal(card?.state, 'ready');
  assert.deepEqual(card.facts.filter(({ label }) => /check/i.test(label)), [{ kind: 'unknown', label: 'Every check was skipped', detail: null }]);
});

await test('a pull request that waits for your review also waits for the checks outside GitHub Actions', async () => {
  const mine = { mergeStates: ['blocked'], reviewers: [TOKEN_OWNER], results: looksTheSame() };
  const stateWith = async (outside: FakePr['outside'], failing?: (call: string) => number | null): Promise<unknown> => {
    const fake = fakeGitHub({ prs: [fakePr({ ...target, ...mine, checks: 'success', ...(outside && { outside }) })], ...(failing && { failing }) });
    const card = await cardFor(appOn(fake), target);
    return [card?.state, card?.why];
  };
  const ready = ['ready', 'Ready to merge'];
  assert.deepEqual(await stateWith({ checks: { circleci: 'failure' } }), ['blocked', 'A check failed']);
  assert.deepEqual(await stateWith({ statuses: ['success', 'error'] }), ['blocked', 'A check failed']);
  assert.deepEqual(await stateWith({ checks: { vercel: null } }), ['waiting', 'Checks are running']);
  assert.deepEqual(await stateWith({ checks: { circleci: 'success', codeql: 'neutral' }, statuses: ['success'] }), ready);
  assert.deepEqual(await stateWith({ checks: { circleci: 'failure' } }, (call) => (call.includes('/commits/') ? 403 : null)), ready);
});

const OUTSIDE = { running: { statuses: ['pending'] }, failed: { statuses: ['failure'] }, passed: { statuses: ['success'] } };

async function shownWithOutside(checks: FakePr['checks'], outside: FakePr['outside']) {
  const pr = fakePr({ ...target, checks, mergeStates: ['blocked'], reviewers: [TOKEN_OWNER], results: looksTheSame(), ...(outside && { outside }) });
  const card = await cardFor(appOn(fakeGitHub({ prs: [pr] })), target);
  return [card?.state, card?.why, card?.facts.find(({ label }) => /check/i.test(label))?.label];
}

await test('without a run in GitHub Actions, outside checks hold a merge back but never count as passed', async () => {
  const [running, failed, passed] = await Promise.all([OUTSIDE.running, OUTSIDE.failed, OUTSIDE.passed].map((outside) => shownWithOutside('none', outside)));
  assert.deepEqual(running?.slice(0, 2), ['waiting', 'Checks are running']);
  assert.deepEqual(failed?.slice(0, 2), ['blocked', 'A check failed']);
  assert.deepEqual(passed?.slice(0, 2), ['waiting', 'GitHub still needs a check or a review']);
});

await test('when every run in GitHub Actions was skipped, a passed outside check does not hide that', async () => {
  const [running, failed, passed] = await Promise.all([OUTSIDE.running, OUTSIDE.failed, OUTSIDE.passed].map((outside) => shownWithOutside('skipped', outside)));
  assert.deepEqual(running?.slice(0, 2), ['waiting', 'Checks are running']);
  assert.deepEqual(failed?.slice(0, 2), ['blocked', 'A check failed']);
  assert.deepEqual(passed, ['ready', 'Ready to merge', 'Every check was skipped']);
});

await test('a failure in GitHub Actions stays a failure while an outside check still runs', async () => {
  assert.deepEqual((await shownWithOutside('failure', OUTSIDE.running)).slice(0, 2), ['blocked', 'A check failed']);
});

await test('an old failed job of GitHub Actions is not taken for an outside check', async () => {
  assert.deepEqual((await shownWithOutside('success', { checks: { 'github-actions': 'failure' } })).slice(0, 2), ['ready', 'Ready to merge']);
});

const refusing = (message: string) => ({ file: async () => new Response(), call: async () => ({ ok: false, status: 403, data: { message }, needs: null }) });

await test('a refusal for asking too often is not taken for a token that may not see outside checks', async () => {
  const commit = { repo: target.repo, sha: 'abc' };
  assert.equal(await withOutside('none', refusing('Resource not accessible by personal access token'), commit), 'none');
  await assert.rejects(withOutside('none', refusing('You have exceeded a secondary rate limit.'), commit), /GitHub answered 403/);
});

await test('checks that GitHub does not answer about are never taken for passed ones', async () => {
  const jobs = { compare: 'success' };
  const asked = (part: string, status: number) => {
    const fake = fakeGitHub({ prs: [fakePr({ ...target, checks: 'success', jobs, mergeStates: ['blocked'], reviewers: [TOKEN_OWNER] })], withoutDoubletake: [target.repo], failing: (call) => (call.includes(part) ? status : null) });
    return cardFor(appOn(fake, settings), target);
  };
  await assert.rejects(asked('/actions/runs?', 403), /GitHub answered 403/);
  await assert.rejects(asked('/jobs?', 504), /GitHub answered 504/);
  await assert.rejects(asked('/check-runs', 429), /GitHub answered 429/);
});

await test('another check that fails or still runs holds it back', async () => {
  const jobs = { compare: 'success' };
  assert.equal((await shownFor({ jobs, checks: 'failure' })).kind, 'none');
  assert.equal((await shownFor({ jobs, checks: null })).kind, 'none');
});

await test('a failed run whose jobs GitHub does not list is never taken for a passed one', async () => {
  const github = { file: async () => new Response(), call: async (path: string) => {
    const runs = [{ id: 1, workflow_id: 1, status: 'completed', conclusion: 'failure' }, { id: 2, workflow_id: 1, status: 'completed', conclusion: 'success' }];
    return path.includes('/jobs?') ? { ok: false, status: 403, data: null, needs: null } : { ok: true, status: 200, data: { workflow_runs: runs }, needs: null };
  } };
  await assert.rejects(checksOf(github, target.repo, 'abc'), /GitHub answered 403/);
});

await test('recorded clips go before checks', async () => {
  assert.equal((await shownFor({ jobs: { compare: 'success' }, results: looksTheSame() })).kind, 'results');
});
