import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT_VERSION, type Results } from '../../format/results.ts';
import type { Proof } from './proof.ts';
import { standing, type Evidence } from './state.ts';

const results: Results = { version: FORMAT_VERSION, sha: 'a', baseSha: null, preview: null, problems: [], none: 'docs only', criteria: [], pages: [] };
const proven: Proof = { kind: 'results', results };
const stateOf = (extra: Partial<Evidence> = {}): string => standing({ mergeState: 'clean', waitsForMyReview: false, checks: 'passed', proof: proven, mergeWithoutProof: false, ...extra }).state;

await test('ready needs a passing proof, passed checks and a clean PR, all three', () => {
  assert.equal(stateOf(), 'ready');
  assert.equal(stateOf({ proof: { kind: 'results', results: { ...results, problems: ['no criteria'] } } }), 'blocked');
  assert.equal(stateOf({ proof: { kind: 'results', results: { ...results, none: null } } }), 'blocked');
  assert.equal(stateOf({ checks: 'failed' }), 'blocked');
  assert.equal(stateOf({ checks: 'running' }), 'waiting');
  for (const mergeState of ['dirty', 'behind', 'unstable', 'draft', 'blocked']) assert.equal(stateOf({ mergeState }), 'blocked', mergeState);
  for (const mergeState of ['unknown', 'anything new']) assert.equal(stateOf({ mergeState }), 'waiting', mergeState);
});

await test('a review from someone else is not a check that still runs, also without any checks', () => {
  assert.equal(stateOf({ mergeState: 'blocked', checks: 'none' }), 'blocked');
  assert.equal(stateOf({ mergeState: 'blocked', checks: 'running' }), 'waiting');
});

const blockedBy = (checks: Evidence['checks']): string => standing({ mergeState: 'blocked', waitsForMyReview: false, checks, proof: proven, mergeWithoutProof: false }).why;

await test('a merge that GitHub blocks after green checks is not blamed on the checks', () => {
  assert.match(blockedBy('passed'), /^Checks are green, but a branch rule/);
  assert.equal(blockedBy('running'), 'Checks are running');
});

await test('a review that only you can give is no reason to wait, once everything else passes', () => {
  const mine = { mergeState: 'blocked', waitsForMyReview: true };
  assert.equal(stateOf(mine), 'ready');
  assert.equal(stateOf({ ...mine, checks: 'running' }), 'waiting');
  assert.equal(stateOf({ ...mine, checks: 'none' }), 'waiting');
  assert.equal(stateOf({ ...mine, checks: 'failed' }), 'blocked');
  assert.equal(stateOf({ ...mine, proof: { kind: 'none' } }), 'blocked');
});

await test('allowing PRs without proof opens nothing else', () => {
  const allowed = { mergeWithoutProof: true };
  assert.equal(stateOf({ proof: { kind: 'none' } }), 'blocked');
  assert.equal(stateOf({ ...allowed, proof: { kind: 'none' } }), 'ready');
  assert.equal(stateOf({ ...allowed, proof: { kind: 'none' }, checks: 'failed' }), 'blocked');
  assert.equal(stateOf({ ...allowed, proof: { kind: 'none' }, mergeState: 'unstable' }), 'blocked');
  assert.equal(stateOf({ ...allowed, proof: { kind: 'broken', why: 'x' } }), 'blocked');
  assert.equal(stateOf({ ...allowed, proof: { kind: 'pending' } }), 'blocked');
  assert.equal(stateOf({ ...allowed, proof: { kind: 'pending' }, checks: 'running' }), 'waiting');
});
