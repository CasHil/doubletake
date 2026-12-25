import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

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

export async function descriptionOf(pr: string | undefined): Promise<string> {
  try {
    const { stdout } = await run('gh', ['pr', 'view', ...(pr === undefined ? [] : [pr]), '--json', 'body', '--jq', '.body']);
    return stdout;
  } catch (error) {
    const reason = error instanceof Error && 'stderr' in error ? String(error.stderr).trim() : '';
    throw new Error(`Couldn't read the pull request with the GitHub CLI (gh)${reason ? `: ${reason}` : '.'}\nSave its description in a file and pass --body description.md.`, { cause: error });
  }
}
