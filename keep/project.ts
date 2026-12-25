import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { currentBranch } from './branch.ts';

const run = promisify(execFile);
const CONFIGS = ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs'].map((extension) => `playwright.config.${extension}`);

const read = (file: string): Promise<string | null> => fs.readFile(file, 'utf8').catch(() => null);

export interface Project {
  config: string | null;
  tests: string;
  hasBaseURL: boolean;
  installed: boolean;
}

export async function lookAt(root: string): Promise<Project> {
  const installed = /"@playwright\/test"\s*:/.test((await read(path.join(root, 'package.json'))) ?? '');
  for (const config of CONFIGS) {
    const text = await read(path.join(root, config));
    if (text === null) continue;
    const code = text.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const tests = /\btestDir\s*:\s*['"`]([^'"`$]+)['"`]/.exec(code)?.[1] ?? '.';
    return { config, tests: path.normalize(tests), hasBaseURL: /\bbaseURL\b/.test(code), installed };
  }
  return { config: null, tests: 'tests', hasBaseURL: false, installed };
}

export const configFor = (url: string): string => `import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: ${JSON.stringify(url).replaceAll('"', "'")} },
});
`;

const PULL_REQUEST = z.object({ number: z.number(), title: z.string(), state: z.string(), body: z.string().nullable() });
const REPOSITORY = z.object({ full_name: z.string(), parent: z.object({ full_name: z.string() }).optional() });
type PullRequest = z.infer<typeof PULL_REQUEST>;

async function github(...args: string[]): Promise<unknown> {
  try {
    const { stdout } = await run('gh', ['api', '-X', 'GET', ...args]);
    return JSON.parse(stdout);
  } catch (error) {
    const reason = error instanceof Error && 'stderr' in error ? String(error.stderr).trim() : '';
    throw new Error(`Couldn't read the pull request with the GitHub CLI (gh)${reason ? `: ${reason}` : '.'}\nSave its description in a file and pass --body description.md.`, { cause: error });
  }
}

async function repositories(): Promise<string[]> {
  const { full_name: here, parent } = REPOSITORY.parse(await github('repos/{owner}/{repo}'));
  return parent === undefined ? [here] : [here, parent.full_name];
}

const from = async (repository: string, head: string, state: 'open' | 'all'): Promise<PullRequest[]> =>
  z.array(PULL_REQUEST).parse(await github(`repos/${repository}/pulls`, '-f', `head=${head}`, '-f', `state=${state}`));

async function ofThisBranch(): Promise<PullRequest> {
  const { owner, name, upstream } = await currentBranch();
  for (const repository of await repositories()) {
    const found = await from(repository, `${owner}:${name}`, 'all');
    const best = found.find(({ state }) => state === 'open') ?? found[0];
    if (best !== undefined) return best;
    const [other] = upstream === null ? [] : await from(repository, `${owner}:${upstream}`, 'open');
    if (other !== undefined) return other;
  }
  throw new Error(`The branch ${name} has no pull request. Pass the number of one: --pr 12.`);
}

async function withNumber(pr: string): Promise<PullRequest> {
  const [here = '', parent] = await repositories();
  const pullIn = async (repository: string): Promise<PullRequest> => PULL_REQUEST.parse(await github(`repos/${repository}/pulls/${pr}`));
  return parent === undefined ? pullIn(here) : pullIn(here).catch(() => pullIn(parent));
}

export async function pullRequest(pr: string | undefined): Promise<PullRequest> {
  if (pr === undefined) return ofThisBranch();
  if (!/^[1-9]\d*$/.test(pr)) throw new Error('--pr needs the number of a pull request, such as 12.');
  return withNumber(pr);
}
