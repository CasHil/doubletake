import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { appOn } from '../demo/app.ts';
import { fakeGitHub, fakePr, type FakePr } from '../demo/github.ts';
import { threeVersions } from '../demo/results.ts';
import { cardFor } from './feed.ts';
import { pick } from './pick.ts';

const BODY = `## Summary

Split the bill.

## Versions

1. Type it
   Given /?variant=a (phone)
   - see "€20 each"
2. Count up
   Given /?variant=b (phone)
   - see "€20 each"

## Merge Danger

None.`;
const PICKED = `## Criteria

1. Count up
   Given /?variant=b (phone)
   - When click "More people"
   - And click "More people"
   - And click "More people"
   - Then see "€20 each"`;

const asking = (extra: Partial<FakePr> = {}): FakePr => fakePr({ number: 7, versions: threeVersions(), checks: 'failure', body: BODY, ...extra });
const { repo, number, sha } = asking();
const target = { repo, number, sha };

await test('a pull request that asks which version to build is ready for you, although its check is red', async () => {
  const card = await cardFor(appOn(fakeGitHub({ prs: [asking()] })), target);
  assert.equal(card?.place, 'ready');
  assert.deepEqual(card.proof.versions?.all.map(({ letter, title, held }) => [letter, title, held]), [[null, 'Now', false], ['A', 'Type it', true], ['B', 'Count up', true], ['C', 'Tap a number', true]]);
});

const placeAt = async (state: string): Promise<string | undefined> => (await cardFor(appOn(fakeGitHub({ prs: [asking({ mergeStates: [state] })] })), target))?.place;

await test('it waits out of sight while it conflicts with its base branch, or is a draft', async () => {
  assert.deepEqual(await Promise.all(['unstable', 'blocked', 'behind', 'dirty', 'draft'].map(placeAt)), ['ready', 'ready', 'ready', 'hidden', 'hidden']);
});

await test('it waits out of sight while there is no film to pick from, and once you picked', async () => {
  assert.equal((await cardFor(appOn(fakeGitHub({ prs: [asking({ versions: threeVersions({ clip: null }) })] })), target))?.place, 'hidden');
  const app = appOn(fakeGitHub({ prs: [asking()] }));
  await pick(app, target, { letter: 'B', remark: '' });
  assert.equal((await cardFor(app, target))?.place, 'hidden');
});

await test('the agent hears which version to build, what to change about it, and the criteria that go with it', async () => {
  const fake = fakeGitHub({ prs: [asking()] });
  assert.deepEqual(await pick(appOn(fake), target, { letter: 'B', remark: ' Use the big price from C. ' }), { ok: true, message: 'Picked B. It comes back here once it is built.' });
  const [{ call, body } = assert.fail('nothing sent')] = fake.writes;
  assert.equal(call, 'POST /repos/acme/site/issues/7/comments');
  const comment = JSON.stringify(body).replaceAll('\\n> ', '\\n');
  for (const part of ['**Picked B in review**', 'Build version B, \\"Count up\\".', 'Change this about it: Use the big price from C.', JSON.stringify(PICKED).slice(1, -1)]) assert.ok(comment.includes(part), `${part} is not in ${comment}`);
});

await test('with a dispatch, the description with only the picked version goes along', async () => {
  const fake = fakeGitHub({ prs: [asking()] });
  await pick(appOn(fake, { sendBack: { via: 'dispatch', repo: 'acme/automation' } }), target, { letter: 'B', remark: '' });
  const described = `## Summary\n\nSplit the bill.\n\n${PICKED}\n\n## Merge Danger\n\nNone.`;
  assert.ok(JSON.stringify(fake.writes).includes(`"description":${JSON.stringify(described)},"replaces":"${createHash('sha256').update(BODY).digest('hex')}"`));
});

await test('none of the versions keeps the page as it is', async () => {
  const fake = fakeGitHub({ prs: [asking()] });
  assert.equal((await pick(appOn(fake), target, { letter: null, remark: 'All too big.' })).message, '#7 stays as it is now.');
  assert.match(JSON.stringify(fake.writes), /none of the versions.*All too big\./);
});

await test('a version that is not there, or not asked for any more, sends nothing', async () => {
  const fake = fakeGitHub({ prs: [asking({ versions: threeVersions({ versions: [] }) })] });
  assert.equal((await pick(appOn(fake), target, { letter: 'B', remark: '' })).stale, true);
  const other = fakeGitHub({ prs: [fakePr({ number: 7 })] });
  assert.equal((await pick(appOn(other), target, { letter: null, remark: '' })).stale, true);
  assert.deepEqual([...fake.writes, ...other.writes], []);
});
