import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMAT_VERSION, results, type Results } from '../format/results.ts';
import { fakeGitHub } from './fixture/github.ts';

const here = (name: string): string => fileURLToPath(new URL(name, import.meta.url));

interface Ran {
  code: number;
  output: string;
}

const run = (script: string, env: Record<string, string>): Promise<Ran> =>
  new Promise((resolve) => {
    execFile('node', [here(script)], { env: { ...process.env, ...env } }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr });
    });
  });

interface Job {
  root: string;
  check: Record<string, string>;
  record: Record<string, string>;
  publish: Record<string, string>;
}

function job(t: TestContext, { body = '', head = 'me/app', api = '' }: { body?: string; head?: string; api?: string }): Job {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-action-'));
  t.after(() => { if (!process.env['KEEP_CLIPS']) fs.rmSync(root, { recursive: true, force: true }); });
  execFileSync('git', ['init', '-q', '--bare', path.join(root, 'me/app.git')]);
  const event = path.join(root, 'event.json');
  const repo = { full_name: 'me/app' };
  fs.writeFileSync(event, JSON.stringify({ pull_request: { number: 7, body, head: { sha: 'a'.repeat(40), repo: { full_name: head } }, base: { sha: 'b'.repeat(40), repo } } }));
  const github = { DOUBLETAKE_TOKEN: 'secret', GITHUB_API_URL: api || 'http://127.0.0.1:9', GITHUB_REPOSITORY: 'me/app' };
  const shared = { GITHUB_EVENT_PATH: event, DOUBLETAKE_DESCRIPTION: path.join(root, 'description.md'), DOUBLETAKE_OUT: path.join(root, 'out') };
  return {
    root,
    check: { ...shared, ...github },
    record: {
      ...shared,
      DOUBLETAKE_START: 'node server.ts',
      DOUBLETAKE_PORT: '4396',
      DOUBLETAKE_READY_PATH: '/',
      DOUBLETAKE_BUILD_TIMEOUT: '10',
      DOUBLETAKE_START_TIMEOUT: '10',
      DOUBLETAKE_CHECKOUTS: here('fixture'),
      DOUBLETAKE_SETUP: '../setup.ts',
      FIXTURE_SESSION: '1',
    },
    publish: {
      ...shared,
      ...github,
      DOUBLETAKE_KEEP_DAYS: '90',
      GITHUB_SERVER_URL: `file://${root}`,
    },
  };
}

const clipsOf = (root: string): string[] =>
  execFileSync('git', ['-C', path.join(root, 'me/app.git'), 'ls-tree', '-r', '--name-only', 'refs/doubletake/pr-7'], { encoding: 'utf8' }).trim().split('\n');

await test('a pull request is played, published and commented on, from its event to its verdict', async (t) => {
  const github = await fakeGitHub(t);
  const body = `## Criteria
1. The account page is open
   Given /account (kept)
   - Then see "Your account"

2. There is a page with prices
   Given / (phone, dark)
   - When go to "/pricing"
   - Then see "Prices"

3. The export opens
   Given /far (kept)
   - When click "Export"
   - Then see "Export image"
`;
  const { root, record, publish } = job(t, { body, api: github.api });
  const recorded = await run('record-pull-request.ts', record);
  assert.equal(recorded.code, 0, recorded.output);
  const published = await run('publish-pull-request.ts', publish);
  assert.equal(published.code, 0, published.output);
  const folder = 'pr-7/aaaaaaa';
  const files = ['1-side-by-side.webp', '1-stacked.webp', '2-side-by-side.webp', '2-stacked.webp', '3-end-after.png', '3-end-before.png', '3-end-spot-1-after.png', '3-end-spot-1-before.png', '3-side-by-side.webp', '3-stacked.webp'];
  const comment = github.comments[0]?.body ?? '';
  assert.deepEqual(clipsOf(root), [...files, 'results.json'].map((file) => `${folder}/${file}`));
  assert.deepEqual(new Set([...comment.matchAll(/aaaaaaa\/([^?"]+)\?raw=true/g)].map(([, file]) => file)), new Set(files.filter((file) => !file.endsWith('stacked.webp'))));
  assert.match(comment, /👀 3 of 3 criteria pass, but more looks different/);
  assert.match(comment, /\/me\/app\/blob\/[0-9a-f]{40}\/pr-7\/aaaaaaa\/2-side-by-side\.webp\?raw=true/);
});

await test('versions to pick from are filmed and commented on, and keep the check red', async (t) => {
  const github = await fakeGitHub(t);
  const body = '## Versions\n1. Plain\n   Given /pricing\n   - see "Prices"\n2. Account\n   Given /account\n   - see "Your account"\n';
  const { root, record, publish } = job(t, { body, api: github.api });
  assert.equal((await run('record-pull-request.ts', record)).code, 0);
  const published = await run('publish-pull-request.ts', publish);
  assert.equal(published.code, 1);
  assert.match(published.output, /::error title=Doubletake::Nothing to merge yet: this pull request asks which version to build/);
  assert.deepEqual(clipsOf(root), ['pr-7/aaaaaaa/versions.json', 'pr-7/aaaaaaa/versions.webp']);
  assert.match(github.comments[0]?.body ?? '', /### Pick a version: A or B[^]*\/pr-7\/aaaaaaa\/versions\.webp\?raw=true/);
});

await test('without an app the check fails after an unchecked comment', async (t) => {
  const github = await fakeGitHub(t);
  const { record, publish } = job(t, { body: '## Criteria\n1. A\n   Given /\n   - see "x"', api: github.api });
  assert.equal((await run('record-pull-request.ts', { ...record, DOUBLETAKE_START: '' })).code, 0);
  const published = await run('publish-pull-request.ts', publish);
  assert.equal(published.code, 1);
  assert.match(published.output, /::error title=Doubletake::The criteria did not pass \(unchecked\)/);
  assert.match(github.comments[0]?.body ?? '', /⚠️ 0 of 1 criteria pass, 1 unchecked/);
});

function passingResults(root: string): void {
  const take = { clip: null, held: true, error: null };
  const passing: Results = {
    version: FORMAT_VERSION, sha: 'a'.repeat(40), baseSha: null, preview: null, problems: [], none: null,
    criteria: [{ n: 1, title: 'A', path: '/', options: {}, steps: [], before: { ...take, held: false }, after: { ...take, clip: '1-after.webp' }, both: null, end: null, verdict: 'pass', reason: null }],
    pages: [],
  };
  fs.mkdirSync(path.join(root, 'out'));
  fs.writeFileSync(path.join(root, 'out/results.json'), JSON.stringify(results.parse(passing)));
}

const oldClips = (root: string, pr: number): void => {
  const env = { ...process.env, GIT_AUTHOR_DATE: '@1600000000 +0000', GIT_COMMITTER_DATE: '@1600000000 +0000' };
  const git = (...args: string[]): string => execFileSync('git', ['-C', path.join(root, 'me/app.git'), '-c', 'user.name=a', '-c', 'user.email=a@b.c', ...args], { env, input: '', encoding: 'utf8' }).trim();
  git('update-ref', `refs/doubletake/pr-${pr}`, git('commit-tree', git('mktree'), '-m', 'Clips'));
};

const refsOf = (root: string): string[] => execFileSync('git', ['-C', path.join(root, 'me/app.git'), 'for-each-ref', '--format=%(refname)'], { encoding: 'utf8' }).trim().split('\n');

await test('a run deletes the clips of a pull request that closed long ago, and passes when GitHub refuses that', async (t) => {
  const github = await fakeGitHub(t);
  const { root, publish } = job(t, { api: github.api });
  passingResults(root);
  fs.writeFileSync(path.join(root, 'out/1-after.webp'), 'clip');
  oldClips(root, 3);
  const refused = await run('publish-pull-request.ts', publish);
  assert.equal(refused.code, 0, refused.output);
  assert.match(refused.output, /::notice title=Doubletake::Old clips couldn't be deleted.*\(403\)/);
  assert.deepEqual(refsOf(root), ['refs/doubletake/pr-3', 'refs/doubletake/pr-7']);
  github.closed.set('3', '2020-09-14T00:00:00Z');
  const cleaned = await run('publish-pull-request.ts', publish);
  assert.equal(cleaned.code, 0, cleaned.output);
  assert.match(cleaned.output, /Deleted the clips of closed pull requests: #3/);
  assert.deepEqual(refsOf(root), ['refs/doubletake/pr-7']);
});

await test('a keep-days that is not a whole number is refused before anything is deleted', async (t) => {
  const github = await fakeGitHub(t);
  const { root, publish } = job(t, { api: github.api });
  passingResults(root);
  fs.writeFileSync(path.join(root, 'out/1-after.webp'), 'clip');
  oldClips(root, 3);
  github.closed.set('3', '2020-09-14T00:00:00Z');
  const outputs: string[] = [];
  for (const days of ['', 'never', '-1']) outputs.push((await run('publish-pull-request.ts', { ...publish, DOUBLETAKE_KEEP_DAYS: days })).output);
  assert.deepEqual(refsOf(root), ['refs/doubletake/pr-3']);
  for (const output of outputs) assert.match(output, /keep-days takes a whole number/);
});

await test('clips that cannot be published still get a comment, and fail the check', async (t) => {
  const github = await fakeGitHub(t);
  const { root, publish } = job(t, { api: github.api });
  passingResults(root);
  const published = await run('publish-pull-request.ts', publish);
  assert.equal(published.code, 1);
  assert.match(github.comments[0]?.body ?? '', /The clip couldn't be published/);
});

await test('a fork, or another event, stops with a notice before anything runs', async (t) => {
  const fork = await run('check-pull-request.ts', job(t, { head: 'someone/app' }).check);
  assert.equal(fork.code, 1);
  assert.match(fork.output, /::error title=Doubletake::Not played: this pull request comes from a fork/);
  assert.equal((await run('check-pull-request.ts', job(t, {}).check)).code, 0);
  const push = path.join(os.tmpdir(), `doubletake-push-${process.pid}.json`);
  fs.writeFileSync(push, '{"ref":"refs/heads/main"}');
  t.after(() => { fs.rmSync(push); });
  assert.match((await run('check-pull-request.ts', { GITHUB_EVENT_PATH: push })).output, /only runs on pull requests/);
});

await test('it plays the description as it is now, and the one from the event when GitHub has no answer', async (t) => {
  const github = await fakeGitHub(t);
  github.pull.body = '## Criteria\nNone: written after the push.';
  const noneOf = async (api: string): Promise<{ none: string | null; output: string }> => {
    const { root, check, record } = job(t, { body: '## Criteria\nNone: written before the push.', api });
    const { output } = await run('check-pull-request.ts', check);
    await run('record-pull-request.ts', { ...record, DOUBLETAKE_START: '' });
    return { none: results.parse(JSON.parse(fs.readFileSync(path.join(root, 'out/results.json'), 'utf8'))).none, output };
  };
  assert.equal((await noneOf(github.api)).none, 'written after the push.');
  const offline = await noneOf('');
  assert.equal(offline.none, 'written before the push.');
  assert.match(offline.output, /::notice title=Doubletake::Playing the description from the start of this run/);
});
