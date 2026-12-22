import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn } from '../demo/app.ts';
import { fakeGitHub, fakePr, passing, type FakePr } from '../demo/github.ts';
import { cardFor } from './feed.ts';

const target = { repo: 'acme/site', number: 7 };
const criterion = (verdict: string): object => ({ n: 1, title: 'x', path: '/', options: {}, steps: [], verdict, reason: null, before: null, after: null });
const files = (...names: string[]) => names.map((filename) => ({ filename, status: 'modified' }));

async function factsOf(pr: Partial<FakePr>, kind: string): Promise<string> {
  const card = await cardFor(appOn(fakeGitHub({ prs: [fakePr({ ...target, results: passing([criterion('pass')]), ...pr })] })), target);
  assert.ok(card);
  return card.facts.filter((fact) => fact.kind === kind).map(({ text }) => text).join('\n');
}

await test('a sensitive file is named, and a database change says that a revert may not undo it', async () => {
  const care = await factsOf({ files: files('db/migrations/7_cents.sql', 'src/auth/login.ts', 'src/checkout/pay.ts', '.github/workflows/ci.yml', 'pnpm-lock.yaml') }, 'care');
  for (const expected of ['the database: db/migrations/7_cents.sql. Reverting', 'login or permissions: src/auth/login.ts', 'payments: src/checkout/pay.ts', 'deploys: .github/workflows/ci.yml', 'dependencies: pnpm-lock.yaml']) assert.ok(care.includes(expected), expected);
  assert.match(await factsOf({ files: files('src/author.ts', 'docs/sessions.md', 'src/filter.test.ts') }, 'good'), /No file name points to login/);
});

await test('deleting a test and changing code without one both ask for a look', async () => {
  assert.match(await factsOf({ files: [{ filename: 'src/a.test.ts', status: 'removed' }] }, 'care'), /Deletes 1 test file: src\/a.test.ts/);
  assert.match(await factsOf({ files: files('src/a.ts') }, 'care'), /no tests/);
  assert.equal(await factsOf({ files: files('README.md') }, 'care'), '');
});

await test('what could not be read is never shown as fine', async () => {
  const unread = { files: null, behind: null };
  assert.match(await factsOf(unread, 'unknown'), /Couldn't compare it with main\nCouldn't read which files changed/);
  assert.equal(await factsOf(unread, 'good'), '1 of 1 criteria proven on this commit\nEvery check passed on this commit');
  assert.match(await factsOf({ results: null }, 'unknown'), /Nothing shows what this changes/);
  assert.match(await factsOf({ results: passing() }, 'unknown'), /Its author says nothing visible changes: only the build changes/);
});

await test('failed proof, failed checks and commits missing from the clips ask for a look', async () => {
  const care = await factsOf({ results: passing([criterion('fail')]), checks: 'failure', behind: 2 }, 'care');
  assert.match(care, /^0 of 1 criteria proven on this commit\nA check failed on this commit\nmain has 2 commits that the clips don't include/);
});

const page = (path: string, look: string): object => ({ path, options: {}, look, reason: null, before: null, after: null });

await test('pages that look different ask for a look, and contradict a description that says nothing changes', async () => {
  const pages = [page('/', 'same'), page('/pricing', 'different'), page('/clock', 'unchecked')];
  assert.match(await factsOf({ results: passing([criterion('pass')], { pages }) }, 'care'), /Looks different now: \/pricing/);
  assert.match(await factsOf({ results: passing([criterion('pass')], { pages }) }, 'unknown'), /Couldn't compare: \/clock/);
  assert.match(await factsOf({}, 'unknown'), /Pages that the criteria don't visit weren't looked at/);
  const card = await cardFor(appOn(fakeGitHub({ prs: [fakePr({ ...target, results: passing([], { pages }) })] })), target);
  assert.deepEqual([card?.state, card?.why], ['blocked', 'It says nothing visible changes, but a page looks different']);
});
