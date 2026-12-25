import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn } from '../demo/app.ts';
import { fakeGitHub, fakePr, type FakePr } from '../demo/github.ts';
import { looksTheSame } from '../demo/results.ts';
import { cardFor } from './feed.ts';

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

await test('another check that fails or still runs holds it back', async () => {
  const jobs = { compare: 'success' };
  assert.equal((await shownFor({ jobs, checks: 'failure' })).kind, 'none');
  assert.equal((await shownFor({ jobs, checks: null })).kind, 'none');
});

await test('recorded clips go before checks', async () => {
  assert.equal((await shownFor({ jobs: { compare: 'success' }, results: looksTheSame() })).kind, 'results');
});
