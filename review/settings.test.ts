import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSettings, shows } from './settings.ts';

const least = { show: { owner: 'acme' }, cloudflareProject: 'acme-doubletake', accessTeam: 'acme' };
const parse = (extra: object = {}) => parseSettings(JSON.stringify({ ...least, ...extra }));

await test('the example file is valid and spells out every default', () => {
  const example = parseSettings(readFileSync(new URL('../examples/review-app/doubletake.json', import.meta.url), 'utf8'));
  assert.deepEqual(example, { ...parse(), hostname: 'review.example.com' });
});

await test('the defaults are the careful ones', () => {
  const settings = parse();
  assert.equal(settings.mergeWithoutProof, false);
  assert.equal(settings.summaryWordLimit, null);
  assert.equal(settings.clipsBranch, 'doubletake-clips');
  assert.deepEqual(settings.sendBack, { via: 'comment' });
});

await test('a typo or an unsafe value is refused with its name', () => {
  assert.throws(() => parse({ mergeWithoutPoof: true }), /mergeWithoutPoof/);
  assert.throws(() => parse({ hostname: 'https://review.example.com/' }), /hostname only/);
  assert.throws(() => parse({ clipsBranch: '../main' }), /Not a branch name/);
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
});
