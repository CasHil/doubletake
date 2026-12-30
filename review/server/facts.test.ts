import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn } from '../demo/app.ts';
import { fakeGitHub, fakePr, type FakePr } from '../demo/github.ts';
import { passing } from '../demo/results.ts';
import { cardFor } from './feed.ts';

const target = { repo: 'acme/site', number: 7 };
const criterion = (verdict: string): object => ({ n: 1, title: 'x', path: '/', options: {}, steps: [], verdict, reason: null, before: null, after: null });
const rust = (...lines: string[]) => ({ files: [{ filename: 'src/reader.rs', status: 'modified', patch: ['@@ -1,2 +1,3 @@ mod tests {', ...lines].join('\n') }] });
const files = (...names: string[]) => names.map((filename) => ({ filename, status: 'modified' }));

async function factsOf(pr: Partial<FakePr>, kind: string): Promise<string> {
  const card = await cardFor(appOn(fakeGitHub({ prs: [fakePr({ ...target, results: passing([criterion('pass')]), ...pr })] })), target);
  assert.ok(card);
  return card.facts.filter((fact) => fact.kind === kind).map(({ label, detail }) => [label, detail].filter(Boolean).join(': ')).join('\n');
}

await test('a sensitive file is named, and a database change says that a revert may not undo it', async () => {
  const care = await factsOf({ files: files('db/migrations/7_cents.sql', 'src/auth/login.ts', 'src/checkout/pay.ts', '.github/workflows/ci.yml', 'pnpm-lock.yaml') }, 'care');
  for (const expected of ['the database: db/migrations/7_cents.sql. Reverting', 'login or permissions: src/auth/login.ts', 'payments: src/checkout/pay.ts', 'deploys: .github/workflows/ci.yml', 'dependencies: pnpm-lock.yaml']) assert.ok(care.includes(expected), expected);
  assert.match(await factsOf({ files: files('src/author.ts', 'docs/sessions.md', 'src/filter.test.ts') }, 'good'), /No file name points to login/);
});

await test('the dependency files of each language are recognised', async () => {
  for (const file of ['bun.lock', 'deno.json', 'api/requirements-dev.txt', 'Pipfile.lock', 'shop.gemspec', 'composer.json', 'go.sum', 'Cargo.toml', 'app/build.gradle.kts', 'gradle/libs.versions.toml', 'pom.xml', 'src/Shop.csproj', 'mix.exs', 'Package.swift', 'pubspec.yaml']) {
    assert.ok((await factsOf({ files: files(file) }, 'care')).includes(`Changes dependencies: ${file}`), file);
  }
  assert.doesNotMatch(await factsOf({ files: files('src/package.json.ts', 'docs/go.mod.md') }, 'care'), /dependencies/);
});

await test('deleting a test and changing code without one both ask for a look', async () => {
  assert.match(await factsOf({ files: [{ filename: 'src/a.test.ts', status: 'removed' }] }, 'care'), /Deletes 1 test file: src\/a.test.ts/);
  assert.match(await factsOf({ files: files('src/a.ts') }, 'care'), /no tests/);
  assert.equal(await factsOf({ files: files('README.md') }, 'care'), '');
});

await test('a Rust test inside the changed file counts as a test, and moving or deleting one does not', async () => {
  for (const start of ['+    #[test]', '+    #[tokio::test(flavor = "current_thread")]', '+#[cfg(test)]']) {
    assert.match(await factsOf(rust(start), 'good'), /Tests changed: src\/reader.rs/, start);
  }
  for (const lines of [['+    let test = 1;'], ['-    #[test]'], ['-    #[test]', '+    #[test]'], ['+    #[test_only]']]) {
    assert.match(await factsOf(rust(...lines), 'care'), /no tests/, lines.join());
  }
});

await test('what could not be read is never shown as fine', async () => {
  const unread = { files: null, behind: null };
  assert.match(await factsOf(unread, 'unknown'), /Not compared with main\nChanged files not read/);
  assert.equal(await factsOf(unread, 'good'), '1 criterion proven\nChecks passed');
  assert.match(await factsOf({ results: null }, 'unknown'), /Nothing shows what this changes/);
  assert.match(await factsOf({ results: passing() }, 'unknown'), /Its author says nothing visible changes: only the build changes/);
});

await test('failed proof, failed checks and commits missing from the clips ask for a look', async () => {
  const care = await factsOf({ results: passing([criterion('fail')]), checks: 'failure', behind: 2 }, 'care');
  assert.match(care, /^0 of 1 criteria proven\nA check failed\nmain has moved on: The clips don't include 2 newer commits/);
  const pages = [{ path: '/', options: {}, look: 'same', reason: null, before: null, after: null }];
  assert.match(await factsOf({ results: passing([], { pages }), behind: 1 }, 'care'), /main has moved on: The pictures don't include 1 newer commit$/m);
  assert.doesNotMatch(await factsOf({ results: passing(), behind: 1 }, 'care'), /moved on/);
});

const page = (path: string, look: string): object => ({ path, options: {}, look, reason: null, before: null, after: null });

await test('pages that look different ask for a look, and contradict a description that says nothing changes', async () => {
  const pages = [page('/', 'same'), page('/pricing', 'different'), page('/clock', 'unchecked')];
  assert.match(await factsOf({ results: passing([criterion('pass')], { pages }) }, 'care'), /1 page looks different: No new criterion covers \/pricing$/m);
  assert.match(await factsOf({ results: passing([criterion('pass')], { pages: [page('/', 'different'), page('/pricing', 'different')] }) }, 'care'), /2 pages look different: \/, \/pricing. No new criterion covers \/pricing$/m);
  for (const verdict of ['pass', 'fail', 'unchecked']) assert.match(await factsOf({ results: passing([criterion(verdict)], { pages: [page('/', 'different')] }) }, 'care'), /^1 page looks different: \/$/m, verdict);
  const ends = { ...criterion('pass'), options: { kept: true }, end: page('/', 'different') };
  assert.match(await factsOf({ results: passing([ends]) }, 'care'), /^A criterion ends with a different picture: x$/m);
  assert.match(await factsOf({ results: passing([criterion('pass')], { pages }) }, 'unknown'), /1 page not compared: \/clock/);
  const partly = { ...page('/status', 'same'), reason: 'A part of it was not compared.' };
  const seen = { results: passing([criterion('pass')], { pages: [page('/', 'same'), partly] }) };
  assert.match(await factsOf(seen, 'unknown'), /1 page compared in part, because something on it changes on every visit: \/status/);
  assert.match(await factsOf(seen, 'good'), /1 page looks the same: \/$/m);
  assert.match(await factsOf({}, 'unknown'), /Other pages not compared/);
  const card = await cardFor(appOn(fakeGitHub({ prs: [fakePr({ ...target, results: passing([], { pages }) })] })), target);
  assert.deepEqual([card?.state, card?.why], ['blocked', 'It says nothing visible changes, but a page looks different']);
});
