import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn, memoryStore } from '../demo/app.ts';
import { fakeGitHub, fakePr, type FakePr } from '../demo/github.ts';
import { looksTheSame, passing, showsNew } from '../demo/results.ts';
import { approvalOf, promiseOf } from './approval.ts';
import { approvalKey, cardFor, sentBackKey } from './feed.ts';

const target = { repo: 'acme/site', number: 7 };
const hide = { nothingToCompare: 'hide', mergeWithoutProof: true };
const look = (options: object, kind: string): object => ({ path: '/', options, look: kind, reason: null, before: null, after: null });

interface Around {
  settings?: object;
  kept?: [string, string][];
  below?: FakePr[];
  without?: string[];
}

async function placeOf(extra: Partial<FakePr>, { settings = hide, kept = [], below = [], without = [] }: Around = {}): Promise<string | undefined> {
  const github = fakeGitHub({ prs: [fakePr({ ...target, results: showsNew(), ...extra }), ...below], withoutDoubletake: without });
  return (await cardFor(appOn(github, settings, memoryStore(new Map(kept))), target))?.place;
}

await test('a pull request is ready for you, has checks running, or is not shown', async () => {
  assert.equal(await placeOf({}), 'ready');
  assert.equal(await placeOf({ checks: null }), 'checking');
  assert.equal(await placeOf({ mergeStates: ['unknown'] }), 'checking');
  assert.equal(await placeOf({ results: null, checks: null }), 'checking');
  for (const extra of [{ checks: 'failure' as const }, { mergeStates: ['dirty'] }, { mergeStates: ['draft'] }, { mergeStates: ['blocked'] }, { results: null }]) {
    assert.equal(await placeOf(extra), 'hidden', JSON.stringify(extra));
  }
});

await test('what you decided on, or what builds on another pull request, is not shown', async () => {
  const { sha } = fakePr(target);
  assert.equal(await placeOf({}, { kept: [[sentBackKey(target), sha]] }), 'hidden');
  assert.equal(await placeOf({}, { kept: [[sentBackKey(target), 'an older commit']] }), 'ready');
  assert.equal(await placeOf({}, { kept: [[approvalKey(target), approvalOf({ sha, base: 'main', change: null, promise: await promiseOf(fakePr(target)) })]] }), 'hidden');
  assert.equal(await placeOf({ base: 'low' }, { below: [fakePr({ number: 6, head: 'low' })] }), 'hidden');
});

await test('with nothing to compare, the settings decide, and a fork is always shown', async () => {
  const nothing: Partial<FakePr>[] = [{ results: looksTheSame() }, { results: passing() }, { results: passing([], { pages: [look({ phone: true }, 'same')] }), checks: null }];
  for (const extra of nothing) {
    assert.equal(await placeOf(extra), 'hidden');
    assert.notEqual(await placeOf(extra, { settings: {} }), 'hidden');
    assert.notEqual(await placeOf({ ...extra, fork: true }), 'hidden');
  }
  assert.equal(await placeOf({ results: null }, { without: [target.repo] }), 'hidden');
  const stays = { n: 1, title: 'x', path: '/', options: { kept: true }, steps: [], verdict: 'pass', reason: null, before: null, after: null };
  assert.equal(await placeOf({ results: passing([stays], { pages: [look({}, 'same')] }) }), 'hidden');
  assert.equal(await placeOf({ results: passing([stays], { pages: [look({}, 'same'), look({ phone: true }, 'different')] }) }), 'ready');
  assert.equal(await placeOf({ results: passing([{ ...stays, end: look({}, 'different') }]) }), 'ready');
  assert.equal(await placeOf({ results: passing([{ ...stays, end: look({}, 'same') }]) }), 'hidden');
});
