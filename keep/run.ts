import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { quote } from './quote.ts';

const require = createRequire(import.meta.url);
const PLAYWRIGHT = path.dirname(require.resolve('playwright/package.json'));
const TIMEOUT = 60_000;
const STEP_TIMEOUT = 5000;
const EXPECT = `import { expect, test } from '@playwright/test';`;

export interface Run {
  passed: boolean;
  output: string;
}

const IMPORT = /^import setup from .*;$/m;

function standalone(code: string, setup: string | null): string {
  const runnable = code.replace(EXPECT, () => `import { expect, test } from ${quote(path.join(PLAYWRIGHT, 'test.js'))};`);
  return setup === null ? runnable : runnable.replace(IMPORT, () => `import setup from ${quote(path.resolve(setup))};`);
}

export async function runTest(code: string, { baseURL, setup, times, browser }: { baseURL: string; setup: string | null; times: number; browser: object }): Promise<Run> {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-keep-'));
  try {
    const config = { testDir: '.', timeout: TIMEOUT, repeatEach: times, workers: 1, reporter: 'line', use: { baseURL, actionTimeout: STEP_TIMEOUT, navigationTimeout: TIMEOUT, launchOptions: browser } };
    await fs.writeFile(path.join(folder, 'kept.spec.ts'), standalone(code, setup));
    await fs.writeFile(path.join(folder, 'playwright.config.ts'), `export default ${JSON.stringify(config)};\n`);
    return await new Promise((resolve) => {
      execFile(process.execPath, [path.join(PLAYWRIGHT, 'cli.js'), 'test'], { cwd: folder, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } }, (error, stdout, stderr) => {
        resolve({ passed: error === null, output: stdout + stderr });
      });
    });
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
}
