import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { firstLine } from './errors.ts';

const ATTEMPTS = 5;
const MISSING_BRANCH = 2;
const AUTHOR = { GIT_AUTHOR_NAME: 'github-actions[bot]', GIT_AUTHOR_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com' };
const COMMITTER = { GIT_COMMITTER_NAME: AUTHOR.GIT_AUTHOR_NAME, GIT_COMMITTER_EMAIL: AUTHOR.GIT_AUTHOR_EMAIL };

interface Remote {
  url: string;
  token: string | null;
}

interface Clips {
  remote: Remote;
  branch: string;
  folder: string;
  files: string[];
  message: string;
  retryDelay?: number;
}

type Git = (...args: string[]) => Promise<string>;

export const clipsFolder = (pr: number, sha: string, app: string | null): string => `pr-${pr}/${sha.slice(0, 7)}${app === null ? '' : `/${app}`}`;

function signIn({ url, token }: Remote): Record<string, string> {
  if (token === null) return {};
  return {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `http.${new URL(url).origin}/.extraheader`,
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`,
  };
}

const gitIn = (directory: string, remote: Remote): Git => async (...args) => {
  const env = { ...process.env, ...AUTHOR, ...COMMITTER, ...signIn(remote), GIT_TERMINAL_PROMPT: '0' };
  const { stdout } = await promisify(execFile)('git', ['-C', directory, ...args], { env });
  return stdout.trim();
};

async function branchExists(git: Git, url: string, ref: string): Promise<boolean> {
  try {
    await git('ls-remote', '--exit-code', url, ref);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === MISSING_BRANCH) return false;
    throw error;
  }
}

async function commitOnTop(git: Git, { remote, branch, folder, message }: Clips): Promise<string> {
  const ref = `refs/heads/${branch}`;
  const parent = (await branchExists(git, remote.url, ref)) ? ['-p', 'FETCH_HEAD'] : [];
  if (parent.length > 0) {
    await git('fetch', '-q', '--depth=1', '--filter=blob:none', remote.url, ref);
    await git('read-tree', 'FETCH_HEAD');
  } else {
    await git('read-tree', '--empty');
  }
  await git('rm', '-r', '-q', '-f', '--cached', '--ignore-unmatch', '--', folder);
  await git('add', '-f', '--', folder);
  return git('commit-tree', await git('write-tree', '--missing-ok'), ...parent, '-m', message);
}

async function pushWithRetries(git: Git, clips: Clips): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const commit = await commitOnTop(git, clips);
      await git('push', '-q', clips.remote.url, `${commit}:refs/heads/${clips.branch}`);
      return commit;
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      console.log(`Pushing the clips failed, attempt ${attempt} of ${ATTEMPTS}: ${firstLine(error)}`);
      await new Promise((resolve) => { setTimeout(resolve, attempt * (clips.retryDelay ?? 2000)); });
    }
  }
}

export async function publishClips(clips: Clips): Promise<string> {
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-clips-'));
  try {
    const git = gitIn(work, clips.remote);
    await git('init', '-q');
    await fs.mkdir(path.join(work, clips.folder), { recursive: true });
    for (const file of clips.files) await fs.copyFile(file, path.join(work, clips.folder, path.basename(file)));
    return await pushWithRetries(git, clips);
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}
