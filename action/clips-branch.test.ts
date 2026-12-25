import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clipsFolder, publishClips } from './clips-branch.ts';

const BRANCH = 'doubletake-clips';

interface Bare {
  url: string;
  directory: string;
  git: (...args: string[]) => string;
  publish: (folder: string, files: Record<string, string>) => Promise<string>;
}

function bareRepo(t: TestContext): Bare {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-bare-'));
  t.after(() => { fs.rmSync(root, { recursive: true, force: true }); });
  const directory = path.join(root, 'repo.git');
  const git = (...args: string[]): string => execFileSync('git', ['-C', directory, ...args], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '--bare', directory]);
  git('config', 'uploadpack.allowFilter', 'true');
  const url = `file://${directory}`;
  const publish = (folder: string, files: Record<string, string>): Promise<string> => {
    const source = fs.mkdtempSync(path.join(root, 'out-'));
    const paths = Object.entries(files).map(([name, text]) => {
      fs.writeFileSync(path.join(source, name), text);
      return path.join(source, name);
    });
    return publishClips({ remote: { url, token: null }, branch: BRANCH, folder, files: paths, message: `Clips for ${folder}`, retryDelay: 50 });
  };
  return { url, directory, git, publish };
}

const listed = ({ git }: Bare): string[] => git('ls-tree', '-r', '--name-only', BRANCH).split('\n');

await test('clips land in the folder of their commit, next to earlier ones', async (t) => {
  const repo = bareRepo(t);
  await repo.publish(clipsFolder(1, 'aaaaaaabbbb', null), { '1-after.gif': 'one', 'results.json': '{}' });
  const commit = await repo.publish(clipsFolder(2, 'ccccccc', null), { '1-after.gif': 'two' });
  assert.deepEqual(listed(repo), ['pr-1/aaaaaaa/1-after.gif', 'pr-1/aaaaaaa/results.json', 'pr-2/ccccccc/1-after.gif']);
  assert.equal(repo.git('rev-parse', BRANCH), commit);
  assert.equal(repo.git('rev-list', '--count', BRANCH), '2');
  assert.equal(repo.git('show', `${BRANCH}:pr-1/aaaaaaa/1-after.gif`), 'one');
  repo.git('fsck', '--strict');
});

await test('playing the same commit again replaces its clips, and old links keep working', async (t) => {
  const repo = bareRepo(t);
  const first = await repo.publish('pr-1/aaaaaaa', { '1-before.gif': 'old', '1-after.gif': 'old' });
  await repo.publish('pr-1/aaaaaaa', { '1-after.gif': 'new' });
  assert.deepEqual(listed(repo), ['pr-1/aaaaaaa/1-after.gif']);
  assert.equal(repo.git('show', `${first}:pr-1/aaaaaaa/1-before.gif`), 'old');
});

await test('pull requests that publish at the same time all get their clips on the branch', async (t) => {
  const repo = bareRepo(t);
  await Promise.all([1, 2, 3].map((pr) => repo.publish(`pr-${pr}/aaaaaaa`, { '1-after.gif': String(pr) })));
  assert.deepEqual(listed(repo), ['pr-1/aaaaaaa/1-after.gif', 'pr-2/aaaaaaa/1-after.gif', 'pr-3/aaaaaaa/1-after.gif']);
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
  await assert.rejects(publishClips({ remote, branch: BRANCH, folder: 'pr-1/aaaaaaa', files: [], message: 'x', retryDelay: 1 }), (error: Error) => {
    assert.doesNotMatch(JSON.stringify(error) + error.message, /secret-token|eC1hY2Nl/);
    return true;
  });
  assert.equal(log.mock.callCount(), 4);
  assert.deepEqual([...headers], [`basic ${btoa('x-access-token:secret-token')}`]);
});
