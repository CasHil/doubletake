import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { publishClips } from './clips-store.ts';

const SHA = 'aaaaaaabbbb';
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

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
