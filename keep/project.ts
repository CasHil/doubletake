import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';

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

const quoted = (text: string): string => `'${JSON.stringify(text).slice(1, -1).replaceAll("'", "\\'")}'`;

export const configFor = (url: string, tests: string): string => `import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: ${quoted(tests)},
  use: { baseURL: ${quoted(url)} },
});
`;

const PULL_REQUEST = z.object({ number: z.number(), title: z.string(), body: z.string().nullable() });
type PullRequest = z.infer<typeof PULL_REQUEST>;

async function gh(...args: string[]): Promise<unknown> {
  const { stdout } = await run('gh', args);
  return JSON.parse(stdout);
}

const withGraphQL = async (pr: string | undefined): Promise<PullRequest> =>
  PULL_REQUEST.parse(await gh('pr', 'view', ...(pr === undefined ? [] : [pr]), '--json', 'number,title,body'));

async function withRest(pr: string | undefined): Promise<PullRequest | undefined> {
  if (pr !== undefined) return PULL_REQUEST.parse(await gh('api', `repos/{owner}/{repo}/pulls/${pr}`));
  const found = z.array(PULL_REQUEST.extend({ state: z.string() })).parse(await gh('api', '-X', 'GET', 'repos/{owner}/{repo}/pulls', '-F', 'head={owner}:{branch}', '-f', 'state=all'));
  return found.find(({ state }) => state === 'open') ?? found[0];
}

function unreadable(error: unknown): never {
  const reason = error instanceof Error && 'stderr' in error ? String(error.stderr).trim() : '';
  throw new Error(`Couldn't read the pull request with the GitHub CLI (gh)${reason ? `: ${reason}` : '.'}\nSave its description in a file and pass --body description.md.`, { cause: error });
}

export async function pullRequest(pr: string | undefined): Promise<PullRequest> {
  const restCanFindIt = pr === undefined || /^[1-9]\d*$/.test(pr);
  const found = await withGraphQL(pr).catch((error: unknown) => (restCanFindIt ? withRest(pr) : Promise.reject(error))).catch(unreadable);
  if (found === undefined) throw new Error('Found no pull request of the branch you are on. Pass its number: --pr 12.');
  return found;
}
