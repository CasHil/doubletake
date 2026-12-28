import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deleteOldClips, publishClips } from './clips-store.ts';

const SHA = 'aaaaaaabbbb';
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const DAY = 86_400_000;

interface Bare {
  root: string;
  remote: { url: string; token: null };
  git: (...args: string[]) => string;
  publish: (pr: number, sha: string, files: Record<string, string>) => Promise<string>;
}

function bareRepo(t: TestContext): Bare {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-bare-'));
  t.after(() => { fs.rmSync(root, { recursive: true, force: true }); });
  const directory = path.join(root, 'repo.git');
  const git = (...args: string[]): string => execFileSync('git', ['-C', directory, ...args], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '--bare', directory]);
  git('config', 'uploadpack.allowFilter', 'true');
  const remote = { url: `file://${directory}`, token: null };
  const publish = (pr: number, sha: string, files: Record<string, string>): Promise<string> => {
    const source = fs.mkdtempSync(path.join(root, 'out-'));
    const paths = Object.entries(files).map(([name, text]) => {
      fs.writeFileSync(path.join(source, name), text);
      return path.join(source, name);
    });
    return publishClips({ remote, pr, sha, files: paths, retryDelay: 50 });
  };
  return { root, remote, git, publish };
}

const refs = ({ git }: Bare): string[] => git('for-each-ref', '--format=%(refname)').split('\n').filter(Boolean);
const listed = ({ git }: Bare, pr: number): string[] => git('ls-tree', '-r', '--name-only', `refs/doubletake/pr-${pr}`).split('\n');

await test('clips land in the folder of their commit, on a ref of their pull request', async (t) => {
  const repo = bareRepo(t);
  const commit = await repo.publish(1, SHA, { '1-after.gif': 'one', 'results.json': '{}' });
  await repo.publish(2, 'ccccccc', { '1-after.gif': 'two' });
  assert.deepEqual(refs(repo), ['refs/doubletake/pr-1', 'refs/doubletake/pr-2']);
  assert.deepEqual(listed(repo, 1), ['pr-1/aaaaaaa/1-after.gif', 'pr-1/aaaaaaa/results.json']);
  assert.deepEqual(listed(repo, 2), ['pr-2/ccccccc/1-after.gif']);
  assert.equal(repo.git('show', `${commit}:pr-1/aaaaaaa/1-after.gif`), 'one');
  repo.git('fsck', '--strict');
});

function withCode({ git }: Bare): string {
  const commit = git('-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit-tree', EMPTY_TREE, '-m', 'Code');
  git('update-ref', 'refs/heads/main', commit);
  return commit;
}

await test('a clone of the code does not download the clips', async (t) => {
  const repo = bareRepo(t);
  const code = withCode(repo);
  const clips = await repo.publish(1, SHA, { '1-after.gif': 'one' });
  const clone = path.join(repo.root, 'clone');
  execFileSync('git', ['clone', '-q', '-b', 'main', repo.remote.url, clone]);
  const has = (commit: string): string => execFileSync('git', ['-C', clone, 'cat-file', '--batch-check'], { input: commit, encoding: 'utf8' }).trim();
  assert.equal(has(code).split(' ')[1], 'commit');
  assert.equal(has(clips), `${clips} missing`);
});

await test('a new recording replaces the one before, without its history', async (t) => {
  const repo = bareRepo(t);
  await repo.publish(1, SHA, { '1-before.gif': 'old', '1-after.gif': 'old' });
  await repo.publish(1, 'ccccccc', { '1-after.gif': 'new' });
  assert.deepEqual(listed(repo, 1), ['pr-1/ccccccc/1-after.gif']);
  assert.equal(repo.git('rev-list', '--count', 'refs/doubletake/pr-1'), '1');
});

function recordedAgo(repo: Bare, pr: number, days: number): void {
  const ref = `refs/doubletake/pr-${pr}`;
  const date = `@${Math.floor((Date.now() - days * DAY) / 1000)} +0000`;
  const env = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  const commit = execFileSync('git', ['-C', path.join(repo.root, 'repo.git'), '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit-tree', `${ref}^{tree}`, '-m', 'Clips'], { env, encoding: 'utf8' });
  repo.git('update-ref', ref, commit.trim());
}

await test('clips go once their pull request has been closed for long enough, and no sooner', async (t) => {
  const repo = bareRepo(t);
  const closedDaysAgo = new Map([[1, 91], [2, 89], [3, null], [5, 100]]);
  for (const pr of [1, 2, 3, 4, 5]) await repo.publish(pr, SHA, { '1-after.gif': String(pr) });
  for (const pr of [1, 2, 3, 5]) recordedAgo(repo, pr, 120);
  repo.git('update-ref', 'refs/doubletake/old', 'refs/doubletake/pr-1');
  const asked: number[] = [];
  const closedAt = async (pr: number): Promise<Date | null> => {
    asked.push(pr);
    const days = closedDaysAgo.get(pr);
    return typeof days === 'number' ? new Date(Date.now() - days * DAY) : null;
  };
  assert.deepEqual(await deleteOldClips({ remote: repo.remote, days: 90, closedAt }), [1, 5]);
  assert.deepEqual(refs(repo), ['refs/doubletake/old', 'refs/doubletake/pr-2', 'refs/doubletake/pr-3', 'refs/doubletake/pr-4']);
  assert.deepEqual(asked, [1, 2, 3, 5], 'a recording younger than the limit costs no request');
});

await test('a repository without clips has nothing to delete', async (t) => {
  const repo = bareRepo(t);
  withCode(repo);
  assert.deepEqual(await deleteOldClips({ remote: repo.remote, days: 90, closedAt: () => Promise.reject(new Error('asked')) }), []);
});

await test('a refused push signs in, gives up, and keeps the token out of the error', async (t) => {
  const log = t.mock.method(console, 'log', () => undefined);
  const headers = new Set<string | undefined>();
  const server = http.createServer((request, response) => {
    headers.add(request.headers.authorization);
    response.writeHead(403).end();
  });
  await new Promise<void>((resolve) => { server.listen(4393, '127.0.0.1', resolve); });
  t.after(() => server.close());
  const remote = { url: 'http://127.0.0.1:4393/nobody/nothing.git', token: 'secret-token' };
  await assert.rejects(publishClips({ remote, pr: 1, sha: SHA, files: [], retryDelay: 1 }), (error: Error) => {
    assert.doesNotMatch(JSON.stringify(error) + error.message, /secret-token|eC1hY2Nl/);
    return true;
  });
  assert.equal(log.mock.callCount(), 4);
  assert.deepEqual([...headers], [`basic ${btoa('x-access-token:secret-token')}`]);
});
