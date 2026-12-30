import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { firstLine } from '../action/errors.ts';

const run = promisify(execFile);
const MAIN = ['origin/HEAD', 'origin/main', 'origin/master', 'main', 'master'];
const SET_BY_HOOKS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_PREFIX'];
const AUTHOR = { GIT_AUTHOR_NAME: 'Doubletake', GIT_AUTHOR_EMAIL: 'doubletake@localhost', GIT_COMMITTER_NAME: 'Doubletake', GIT_COMMITTER_EMAIL: 'doubletake@localhost' };

const outsideHooks = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([name]) => !SET_BY_HOOKS.includes(name)));

async function git(cwd: string, args: string[], env: Record<string, string> = {}): Promise<string> {
  const { stdout } = await run('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd, env: { ...outsideHooks(), GIT_LFS_SKIP_SMUDGE: '1', ...env }, maxBuffer: Infinity });
  return stdout.trim();
}

const commitOf = (root: string, name: string): Promise<string | null> => git(root, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${name}^{commit}`]).catch(() => null);

export async function rootOf(folder: string): Promise<string> {
  return git(folder, ['rev-parse', '--show-toplevel']).catch((error: unknown) => {
    throw new Error('This is not a folder of a git repository.', { cause: error });
  });
}

async function mainOf(root: string, asked: string | undefined): Promise<string> {
  for (const name of asked === undefined ? MAIN : [asked]) {
    const commit = await commitOf(root, name);
    if (commit !== null) return commit;
  }
  throw new Error(asked === undefined ? 'Found no main branch to compare with. Name it: --base origin/develop' : `There is no branch or commit called "${asked}" here.`);
}

async function whereItBegan(root: string, asked: string | undefined): Promise<string> {
  const main = await mainOf(root, asked);
  return git(root, ['merge-base', 'HEAD', main]).catch((error: unknown) => {
    throw new Error(`Found no commit that your branch and ${asked ?? 'the main branch'} share. In a shallow clone, run: git fetch --unshallow`, { cause: error });
  });
}

async function copyWithItsTime(from: string, to: string): Promise<void> {
  const { atimeMs, mtimeMs } = await fs.stat(from);
  await fs.copyFile(from, to);
  await fs.utimes(to, Math.floor(atimeMs / 1000), Math.floor(mtimeMs / 1000));
}

async function emptyCheckout(root: string, folder: string): Promise<void> {
  const inRoot = async (name: string): Promise<string> => path.resolve(root, await git(root, ['rev-parse', '--git-path', name]));
  await git(root, ['init', '--quiet', folder]);
  await fs.writeFile(path.join(folder, '.git/objects/info/alternates'), `${await inRoot('objects')}\n`);
  await fs.mkdir(path.join(folder, '.git/info'), { recursive: true });
  for (const name of ['shallow', 'index', 'info/exclude']) await copyWithItsTime(await inRoot(name), path.join(folder, '.git', name)).catch(() => undefined);
}

async function checkOut(folder: string, commit: string): Promise<void> {
  await fs.rm(path.join(folder, '.git/index'), { force: true });
  await git(folder, ['checkout', '--quiet', '--force', '--detach', commit]);
}

async function commitEverything(root: string, folder: string): Promise<string> {
  const from = { GIT_DIR: path.join(folder, '.git'), GIT_WORK_TREE: root };
  const head = await git(root, ['rev-parse', 'HEAD']);
  await git(root, ['add', '--all'], from);
  const tree = await git(root, ['write-tree'], from);
  return git(root, ['commit-tree', tree, '-p', head, '-m', 'Your folder as it is now'], { ...from, ...AUTHOR });
}

export async function checkOutBoth(root: string, { checkouts, base }: { checkouts: string; base: string | undefined }): Promise<{ before: string; after: string }> {
  const [old, now] = [path.join(checkouts, 'base'), path.join(checkouts, 'pr')];
  const before = await whereItBegan(root, base);
  await emptyCheckout(root, now);
  const after = await commitEverything(root, now).catch((error: unknown) => {
    throw new Error(`Couldn't copy your folder: ${firstLine(error)}`, { cause: error });
  });
  if ((await git(now, ['rev-parse', `${after}^{tree}`])) === (await git(root, ['rev-parse', `${before}^{tree}`]))) throw new Error(`Nothing in this folder differs from ${before.slice(0, 7)}, so there is no change to try.`);
  await checkOut(now, after);
  await emptyCheckout(root, old);
  await checkOut(old, before);
  return { before, after };
}
