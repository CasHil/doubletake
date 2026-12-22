import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeGitHub, fakePr } from '../demo/github.ts';
import { github } from './github.ts';
import { openPulls, readPull, stackedOn } from './pull.ts';

const REPO = 'acme/site';
const prs = [
  fakePr({ number: 6, head: 'low' }),
  fakePr({ number: 7, base: 'low' }),
  fakePr({ number: 8, base: 'release' }),
  fakePr({ number: 9, head: 'release', fork: true }),
];
const api = github('t', fakeGitHub({ prs }).fetcher);

async function ontoOf(number: number): Promise<string | null> {
  const pr = await readPull(api, { repo: REPO, number });
  assert.ok(pr);
  return stackedOn(api, pr);
}

await test('a PR is stacked only when its base is the branch of an open PR in the same repo', async () => {
  assert.equal(await ontoOf(6), null);
  assert.equal(await ontoOf(7), 'low');
  assert.equal(await ontoOf(8), null);
});

await test('the PRs on a branch are listed, and an unknown PR is null', async () => {
  assert.deepEqual(await openPulls(api, REPO, { base: 'low' }), [7]);
  assert.equal(await readPull(api, { repo: REPO, number: 404 }), null);
});
