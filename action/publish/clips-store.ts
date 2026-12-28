import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { CLIPS_REFS, clipsFolder, clipsRef } from '../../format/clips.ts';
import { firstLine } from '../errors.ts';

const ATTEMPTS = 5;
const DAY_MS = 86_400_000;
const AUTHOR = { GIT_AUTHOR_NAME: 'github-actions[bot]', GIT_AUTHOR_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com' };
const COMMITTER = { GIT_COMMITTER_NAME: AUTHOR.GIT_AUTHOR_NAME, GIT_COMMITTER_EMAIL: AUTHOR.GIT_AUTHOR_EMAIL };

interface Remote {
  url: string;
  token: string | null;
}

interface Clips {
  remote: Remote;
  pr: number;
  sha: string;
  files: string[];
  retryDelay?: number;
}

interface OldClips {
  remote: Remote;
  days: number;
  closedAt: (pr: number) => Promise<Date | null>;
}

type Git = (...args: string[]) => Promise<string>;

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

async function pushWithRetries(git: Git, commit: string, { remote, pr, retryDelay = 2000 }: Clips): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await git('push', '-q', '--force', remote.url, `${commit}:${clipsRef(pr)}`);
      return;
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      console.log(`Pushing the clips failed, attempt ${attempt} of ${ATTEMPTS}: ${firstLine(error)}`);
      await new Promise((resolve) => { setTimeout(resolve, attempt * retryDelay); });
    }
  }
}

async function withRepository<T>(remote: Remote, use: (git: Git, directory: string) => Promise<T>): Promise<T> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-clips-'));
  try {
    const git = gitIn(directory, remote);
    await git('init', '-q');
    return await use(git, directory);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}

export const publishClips = (clips: Clips): Promise<string> =>
  withRepository(clips.remote, async (git, directory) => {
    const folder = path.join(directory, clipsFolder(clips.pr, clips.sha));
    await fs.mkdir(folder, { recursive: true });
    for (const file of clips.files) await fs.copyFile(file, path.join(folder, path.basename(file)));
    await git('add', '-f', '--', '.');
    const commit = await git('commit-tree', await git('write-tree'), '-m', `Clips for #${clips.pr} at ${clips.sha.slice(0, 7)}`);
    await pushWithRetries(git, commit, clips);
    return commit;
  });

async function recordedBefore(git: Git, url: string, time: number): Promise<number[]> {
  if (!(await git('ls-remote', url, `${CLIPS_REFS}*`))) return [];
  await git('fetch', '-q', '--depth=1', '--filter=tree:0', url, `${CLIPS_REFS}*:${CLIPS_REFS}*`);
  const lines = (await git('for-each-ref', '--format=%(committerdate:unix) %(refname)', 'refs/doubletake')).split('\n').filter(Boolean);
  return lines.map((line) => line.split(' ')).flatMap(([seconds, ref = '']) => (Number(seconds) * 1000 < time ? [Number(ref.slice(CLIPS_REFS.length))] : []));
}

export const deleteOldClips = ({ remote, days, closedAt }: OldClips): Promise<number[]> =>
  withRepository(remote, async (git) => {
    const limit = Date.now() - days * DAY_MS;
    const old: number[] = [];
    for (const pr of await recordedBefore(git, remote.url, limit)) {
      const closed = await closedAt(pr);
      if (closed && closed.getTime() < limit) old.push(pr);
    }
    if (old.length > 0) await git('push', '-q', remote.url, ...old.map((pr) => `:${clipsRef(pr)}`));
    return old;
  });
