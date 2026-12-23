import fs from 'node:fs/promises';
import path from 'node:path';
import type { Browser } from 'playwright';
import { open } from '../action/page.ts';
import { firstLine } from '../action/errors.ts';
import { setupStates } from '../action/setup.ts';
import { contextOptions } from '../action/take.ts';
import { parseCriteria, type Criterion } from '../format/criteria.ts';
import { withInstalledBrowser } from './browser.ts';
import { translate } from './code.ts';
import { fileName, testFile } from './file.ts';
import { runTest, type Run } from './run.ts';

const RUNS = 3;

export interface Wanted {
  body: string;
  n: number;
  url: string;
  baseUrl: string | null;
  setup: string | null;
  directory: string;
}

function pick(body: string, n: number): Criterion {
  const { criteria, problems, none } = parseCriteria(body);
  if (none !== null) throw new Error(`This pull request has no criteria. It says: ${none}`);
  if (criteria.length === 0) throw new Error(problems.join('\n'));
  const criterion = criteria[n - 1];
  if (!criterion) throw new Error(`There is no criterion ${n}. The pull request has:\n${criteria.map((c, i) => `${i + 1}. ${c.title}`).join('\n')}`);
  if (criterion.error !== null) throw new Error(`Criterion ${n} can't be played: ${criterion.error}`);
  return criterion;
}

async function linesFor(browser: Browser, criterion: Criterion, origin: string, setup: string | null): Promise<string[]> {
  const storageState = await setupStates(setup, origin)(criterion.options);
  const context = await browser.newContext({ ...contextOptions(criterion.options), ...(storageState ? { storageState } : {}) });
  try {
    const page = await context.newPage();
    await open(page, origin, criterion.path ?? '/');
    const lines: string[] = [];
    for (const step of criterion.steps) lines.push(await translate(page, step, origin));
    return lines;
  } finally {
    await context.close();
  }
}

function reasonIn({ output }: Run): string {
  const error = /^\s*(\w*Error: .*)$/m.exec(output)?.[1];
  if (error === undefined) return output.trim();
  const waited = /waiting for (.+)$/m.exec(output)?.[1];
  return waited === undefined ? error : `It waited for ${waited}.`;
}

async function checkBase(code: string, { baseUrl, setup }: Wanted, browser: { open: Browser; launch: object }, criterion: Criterion): Promise<string> {
  if (baseUrl === null) return 'Not tried on the old version. Pass --base-url to see it fail there.';
  if (criterion.options.kept) return 'Not tried on the old version, because `kept` means that it already worked there.';
  const page = await browser.open.newPage();
  await open(page, baseUrl, criterion.path ?? '/').finally(() => page.close());
  const old = await runTest(code, { baseURL: baseUrl, setup, times: 1, browser: browser.launch });
  if (old.passed) throw new Error('The test also passes on the old version, so it would never notice that this change broke. Nothing was written.');
  return `Fails on the old version. ${firstLine(reasonIn(old))}`;
}

export async function keep(wanted: Wanted): Promise<{ file: string; notes: string[] }> {
  const criterion = pick(wanted.body, wanted.n);
  const file = path.join(wanted.directory, fileName(criterion.title, wanted.n));
  if (await fs.access(file).then(() => true, () => false)) throw new Error(`${file} already exists. Rename or remove it first.`);
  return withInstalledBrowser(async (browser, launch) => {
    const lines = await linesFor(browser, criterion, wanted.url, wanted.setup);
    const code = testFile({ criterion, lines, directory: wanted.directory, setup: wanted.setup });
    const now = await runTest(code, { baseURL: wanted.url, setup: wanted.setup, times: RUNS, browser: launch });
    if (!now.passed) throw new Error(`The steps hold, but not as a Playwright test, so nothing was written.\n${reasonIn(now)}\n\nThe test was:\n\n${code}`);
    const before = await checkBase(code, wanted, { open: browser, launch }, criterion);
    await fs.mkdir(wanted.directory, { recursive: true });
    await fs.writeFile(file, code, { flag: 'wx' });
    return { file, notes: [`Passes on ${wanted.url}, ${RUNS} times in a row.`, before] };
  });
}
