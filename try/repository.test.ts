import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { checkOutBoth, rootOf } from './repository.ts';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-repository-'));
process.on('exit', () => { fs.rmSync(temporary, { recursive: true, force: true }); });

const newFolder = (): string => fs.mkdtempSync(path.join(temporary, 'folder-'));

const gitIn = (cwd: string) => (...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=Ann', '-c', 'user.email=ann@example.com', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();

function shop(): { root: string; git: (...args: string[]) => string; write: (file: string, text: string) => void } {
  const root = newFolder();
  const git = gitIn(root);
  const write = (file: string, text: string): void => { fs.writeFileSync(path.join(root, file), text); };
  git('init', '--quiet', '--initial-branch', 'main');
  for (const file of ['page', 'gone', 'staged']) write(file, 'old');
  write('.gitignore', 'secret\n');
  git('add', '.');
  git('commit', '--quiet', '-m', 'Open the shop');
  return { root, git, write };
}

const filesIn = (folder: string): Record<string, string> =>
  Object.fromEntries(fs.readdirSync(folder).filter((file) => file !== '.git').map((file) => [file, fs.readFileSync(path.join(folder, file), 'utf8')]));

const both = async (root: string, base?: string): Promise<{ old: Record<string, string>; now: Record<string, string> }> => {
  const checkouts = newFolder();
  await checkOutBoth(root, { checkouts, base });
  return { old: filesIn(path.join(checkouts, 'base')), now: filesIn(path.join(checkouts, 'pr')) };
};

const everythingIn = (folder: string): string[] => fs.readdirSync(folder, { recursive: true, encoding: 'utf8' }).toSorted();

await test('it takes the folder as it is, without what git ignores, and leaves the repository alone', async () => {
  const { root, git, write } = shop();
  write('page', 'new');
  write('added', 'new');
  write('staged', 'new');
  write('secret', 'key');
  write('mine', 'notes');
  fs.appendFileSync(path.join(root, '.git/info/exclude'), 'mine\n');
  git('add', 'staged');
  fs.rmSync(path.join(root, 'gone'));
  const [status, inside] = [git('status', '--short'), everythingIn(path.join(root, '.git'))];
  const { old, now } = await both(root);
  assert.deepEqual(old, { '.gitignore': 'secret\n', gone: 'old', page: 'old', staged: 'old' });
  assert.deepEqual(now, { '.gitignore': 'secret\n', added: 'new', page: 'new', staged: 'new' });
  assert.equal(git('status', '--short'), status);
  assert.deepEqual(everythingIn(path.join(root, '.git')), inside);
});

await test('it takes an edit made in the same second as the last git add, also when the size stays the same', async () => {
  const { root, git, write } = shop();
  await setTimeout(1050 - (Date.now() % 1000));
  write('page', 'mid');
  git('add', 'page');
  write('page', 'new');
  await setTimeout(1100);
  assert.equal((await both(root)).now['page'], 'new');
});

await test('it compares with where the branch began, not with what main got later', async () => {
  const { root, git, write } = shop();
  git('switch', '--quiet', '-c', 'feature');
  write('page', 'new');
  git('commit', '--quiet', '-am', 'Change the page');
  git('switch', '--quiet', 'main');
  write('gone', 'later');
  git('commit', '--quiet', '-am', 'Change something else');
  git('switch', '--quiet', 'feature');
  const { old, now } = await both(root);
  assert.deepEqual([old['page'], old['gone'], now['page'], now['gone']], ['old', 'old', 'new', 'old']);
});

await test('another branch to compare with, and a hook that set GIT_DIR, both work', async () => {
  const { root, git, write } = shop();
  git('branch', '--move', 'develop');
  write('page', 'new');
  await assert.rejects(both(root), /Found no main branch .*--base/);
  process.env['GIT_DIR'] = '/nowhere';
  try {
    assert.equal((await both(root, 'develop')).now['page'], 'new');
  } finally {
    delete process.env['GIT_DIR'];
  }
});

await test('it says so when there is nothing to compare', async () => {
  const { root } = shop();
  await assert.rejects(both(root), /no change to try/);
  await assert.rejects(both(root, 'develop'), /no branch or commit called "develop"/);
  await assert.rejects(both(root, '--all'), /no branch or commit called "--all"/);
  await assert.rejects(rootOf(newFolder()), /not a folder of a git repository/);
});

await test('it also works in a second worktree and in a shallow clone', async () => {
  const { root, git, write } = shop();
  write('page', 'middle');
  git('commit', '--quiet', '-am', 'Paint the page');
  const [worktree, clone] = [path.join(newFolder(), 'copy'), path.join(newFolder(), 'copy')];
  git('worktree', 'add', '--quiet', '-b', 'second', worktree);
  git('clone', '--quiet', '--depth', '1', `file://${root}`, clone);
  for (const folder of [worktree, clone]) {
    fs.writeFileSync(path.join(folder, 'page'), 'new');
    const { old, now } = await both(folder);
    assert.deepEqual([old['page'], now['page']], ['middle', 'new']);
  }
});
