import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn } from '../demo/app.ts';
import { fakeGitHub, fakePr, looksTheSame, type FakePr } from '../demo/github.ts';
import { heldBack } from '../shared/card.ts';
import { cardFor } from './feed.ts';

const target = { repo: 'acme/site', number: 7 };
const prose = { filename: 'docs/returns.md', status: 'modified', changes: 2, patch: '@@ -1,2 +1,2 @@\n # Returns\n-14 days\n+30 days\n\\ No newline at end of file' };

async function cardOf(pr: Partial<FakePr>, { withoutDoubletake = [target.repo], settings = {} }: { withoutDoubletake?: string[]; settings?: object } = {}) {
  const card = await cardFor(appOn(fakeGitHub({ prs: [fakePr({ ...target, files: [prose], ...pr })], withoutDoubletake }), settings), target);
  assert.ok(card);
  return card;
}

const kindWith = async (...files: NonNullable<FakePr['files']>) => (await cardOf({ files })).proof.kind;

await test('a pull request that only changes text shows every changed line, and that is its proof', async () => {
  const card = await cardOf({});
  assert.deepEqual([card.state, card.proof.kind, heldBack(card)], ['ready', 'text', null]);
  assert.deepEqual(card.proof.text, [{ path: 'docs/returns.md', from: null, removed: false, lines: [
    { kind: 'gap', text: '' }, { kind: 'same', text: '# Returns' }, { kind: 'removed', text: '14 days' }, { kind: 'added', text: '30 days' },
  ] }]);
  assert.equal((await cardOf({}, { withoutDoubletake: [] })).proof.kind, 'text');
});

await test('one file that is not text, or that cannot be shown whole, and it is no proof', async () => {
  assert.equal(await kindWith(prose, { filename: 'src/a.ts', status: 'modified' }), 'none');
  assert.equal(await kindWith({ ...prose, filename: 'requirements.txt' }), 'none');
  assert.equal(await kindWith({ ...prose, previous_filename: 'src/returns.ts', status: 'renamed' }), 'none');
  assert.equal(await kindWith({ filename: 'docs/long.md', status: 'modified', changes: 9000 }), 'none');
  assert.equal(await kindWith({ ...prose, changes: 3 }), 'none');
  assert.equal(await kindWith({ ...prose, changes: 1001, patch: `@@\n${'+a\n'.repeat(1001)}` }), 'none');
});

await test('clips go before text, and text waits for Doubletake to finish', async () => {
  assert.equal((await cardOf({ results: looksTheSame() }, { withoutDoubletake: [] })).proof.kind, 'results');
  assert.deepEqual(await cardOf({ checks: null }, { withoutDoubletake: [] }).then(({ proof, state }) => [proof.kind, state]), ['pending', 'waiting']);
});

await test('the settings say which text you are asked about, and the rest waits with its reason', async () => {
  const heldWith = async (globs: string[], file = {}): Promise<string | null> =>
    heldBack(await cardOf({ files: [{ ...prose, ...file }] }, { settings: { textProof: { 'Acme/site': globs } } }));
  const leftOut = 'It only changes text that your settings leave out';
  for (const glob of ['docs/**', 'docs/*.md', '**/returns.md', '**']) assert.equal(await heldWith([glob]), null, glob);
  for (const glob of ['*.md', 'docs/returnsXmd', 'docs/return', 'doc?/returns.md']) assert.equal(await heldWith([glob]), leftOut, glob);
  assert.equal(await heldWith([]), leftOut);
  assert.equal(await heldWith(['README.md'], { filename: 'README.md' }), null);
  assert.equal(await heldWith(['old/*'], { previous_filename: 'old/returns.md', status: 'renamed' }), null);
  assert.equal(heldBack(await cardOf({}, { settings: { textProof: { 'acme/other': [] } } })), null);
});

await test('characters that hide or reorder text are made visible', async () => {
  const card = await cardOf({ files: [{ ...prose, changes: 1, patch: '@@\n+safe\u202e\u200b' }] });
  assert.equal(card.proof.text[0]?.lines[1]?.text, 'safe\ufffd\ufffd');
});

await test('a failed check still holds it back', async () => {
  assert.equal((await cardOf({ checks: 'failure' })).state, 'blocked');
});
