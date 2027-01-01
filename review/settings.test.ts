import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSettings, proofChecksOf, sendBackFor, shows } from './settings.ts';

const least = { show: { owner: 'acme' }, cloudflareProject: 'acme-doubletake', accessTeam: 'acme' };
const parse = (extra: object = {}) => parseSettings(JSON.stringify({ ...least, ...extra }));

await test('the example file holds only what is required, so an older version accepts it too', () => {
  assert.deepEqual(JSON.parse(readFileSync(new URL('../examples/review-app/doubletake.json', import.meta.url), 'utf8')), least);
  for (const name of Object.keys(least)) assert.throws(() => parse({ [name]: undefined }), new RegExp(name));
});

await test('the defaults are the careful ones', () => {
  assert.deepEqual(parse(), {
    ...least,
    title: 'Doubletake',
    hostname: null,
    summaryWordLimit: null,
    mergeMethod: 'merge',
    proofChecks: {},
    nothingToCompare: 'show',
    textProof: {},
    mergeWithoutProof: false,
    deleteMergedBranch: true,
    sendBack: { via: 'comment' },
  });
});

await test('a typo or an unsafe value is refused with its name', () => {
  assert.throws(() => parse({ mergeWithoutPoof: true }), /mergeWithoutPoof/);
  assert.throws(() => parse({ hostname: 'https://review.example.com/' }), /hostname only/);
  assert.throws(() => parse({ sendBack: { via: 'dispatch' } }), /repo/);
  assert.throws(() => parse({ show: { repos: [] } }));
});

await test('only repos of the owner, or on the list, are shown', () => {
  const owner = parse();
  assert.equal(shows(owner, 'acme/site'), true);
  assert.equal(shows(owner, 'Acme/site'), true);
  assert.equal(shows(owner, 'acme-evil/site'), false);
  for (const odd of ['acme/..', 'acme/a/b', 'acme', '', 'acme/site?x=1']) assert.equal(shows(owner, odd), false, odd);
  const list = parse({ show: { repos: ['acme/site'] } });
  assert.equal(shows(list, 'acme/site'), true);
  assert.equal(shows(list, 'acme/api'), false);
  const two = parse({ show: { repos: ['acme/site', 'acme/api'] } });
  assert.equal(shows(two, 'acme/api'), true);
  assert.equal(shows(two, 'acme/site'), true);
});

await test('proof checks are found per repo in any letter case, and are empty otherwise', () => {
  const settings = parse({ proofChecks: { 'acme/site': ['build'] } });
  assert.deepEqual(proofChecksOf(settings, 'Acme/Site'), ['build']);
  assert.deepEqual(proofChecksOf(settings, 'acme/api'), []);
});

const pull = (name: string, head: string | null, secret = false) => ({
  head: { repo: head === null ? null : { full_name: head } },
  base: { repo: { full_name: name, private: secret } },
});

await test('a dispatch goes back only for a branch of the same, not secret, repo', () => {
  const comment = { via: 'comment' };
  const dispatch = { via: 'dispatch', repo: 'acme/review' } as const;
  assert.deepEqual(sendBackFor(parse(), pull('acme/site', 'acme/site')), comment);
  const settings = parse({ sendBack: dispatch });
  assert.deepEqual(sendBackFor(settings, pull('acme/site', 'acme/site')), dispatch);
  assert.deepEqual(sendBackFor(settings, pull('acme/site', 'evil/site')), comment);
  assert.deepEqual(sendBackFor(settings, { head: {}, base: pull('acme/site', null).base }), comment);
  assert.deepEqual(sendBackFor(settings, pull('acme/site', null)), comment);
  assert.deepEqual(sendBackFor(settings, pull('acme/site', 'acme/site', true)), comment);
  assert.deepEqual(sendBackFor(settings, pull('acme/review', 'acme/review', true)), dispatch);
});
