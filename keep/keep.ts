import fs from 'node:fs/promises';
import path from 'node:path';
import type { Browser, BrowserContext } from 'playwright';
import { open, sayOk, watchFrames, watchRequests } from '../action/browser/page.ts';
import { firstLine } from '../action/errors.ts';
import { setupStates } from '../action/app/setup.ts';
import { contextOptions } from '../action/film/take.ts';
import { parseCriteria, type Criterion } from '../format/criteria.ts';
import { withInstalledBrowser } from './browser.ts';
import { translate, type Way } from './code.ts';
import { fileName, testFile, type Kept } from './file.ts';
import { runTest, type Run } from './run.ts';

const RUNS = 3;
const WAYS = (['fill', 'keys'] as const).flatMap((typing): Way[] => [{ typing, drag: 'in steps' }, { typing, drag: 'at once' }]);

export interface Wanted {
  body: string;
  n: number;
  url: string;
  baseUrl: string | null;
  setup: string | null;
  directory: string;
}

export function criteriaIn(body: string): Criterion[] {
  const { criteria, problems, none } = parseCriteria(body);
  if (none !== null) throw new Error(`This pull request has no criteria. It says: ${none}`);
  if (criteria.length === 0) throw new Error(problems.join('\n'));
  return criteria;
}

function pick(body: string, n: number): Criterion {
  const criteria = criteriaIn(body);
  const criterion = criteria[n - 1];
  if (!criterion) throw new Error(`There is no criterion ${n}. The pull request has:\n${criteria.map((c, i) => `${i + 1}. ${c.title}`).join('\n')}`);
  if (criterion.error !== null) throw new Error(`Criterion ${n} can't be played: ${criterion.error}`);
  return criterion;
}

async function contextFor(browser: Browser, { options }: Criterion, { url: origin, setup }: Pick<Wanted, 'url' | 'setup'>): Promise<BrowserContext> {
  const storageState = await setupStates(setup, origin)(options);
  return browser.newContext({ ...contextOptions(options), ...(storageState ? { storageState } : {}) });
}

async function linesFor(browser: Browser, criterion: Criterion, { url: origin, setup }: Wanted, way: Way): Promise<Pick<Kept, 'lines' | 'answersOk'>> {
  const context = await contextFor(browser, criterion, { url: origin, setup });
  try {
    const page = await context.newPage();
    const questions: string[] = [];
    sayOk(page, (question) => { questions.push(question); });
    watchRequests(page);
    watchFrames(page);
    await open(page, origin, criterion.path ?? '/');
    const lines: string[] = [];
    for (const step of criterion.steps) lines.push(...await translate(page, step, { origin, ...way }));
    return { lines, answersOk: questions.length > 0 };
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
  if (baseUrl === null) return 'Not tried on the old version. Pass --old-app to see it fail there.';
  if (criterion.options.kept) return 'Not tried on the old version, because `kept` means that it already worked there.';
  const context = await contextFor(browser.open, criterion, { url: baseUrl, setup });
  try {
    await open(await context.newPage(), baseUrl, criterion.path ?? '/');
  } finally {
    await context.close();
  }
  const old = await runTest(code, { baseURL: baseUrl, setup, times: 1, browser: browser.launch });
  if (old.passed) throw new Error('The test also passes on the old version, so it would never notice that this change broke. Nothing was written.');
  return `Fails on the old version. ${firstLine(reasonIn(old))}`;
}

async function workingTest(browser: { open: Browser; launch: object }, criterion: Criterion, wanted: Wanted): Promise<string> {
  const { directory, setup, url } = wanted;
  let problem = '';
  let last = '';
  for (const way of WAYS) {
    if (last !== '' && !last.includes(way.drag === 'at once' ? '.dragTo(' : '.fill(')) continue;
    const code = testFile({ criterion, ...await linesFor(browser.open, criterion, wanted, way), directory, setup });
    last = code;
    const run = await runTest(code, { baseURL: url, setup, times: RUNS, browser: browser.launch });
    if (run.passed) return code;
    problem = `${reasonIn(run)}\n\nThe test was:\n\n${code}`;
  }
  throw new Error(`The steps hold, but not as a Playwright test, so nothing was written.\n${problem}`);
}

export async function keep(wanted: Wanted): Promise<{ file: string; notes: string[] }> {
  const criterion = pick(wanted.body, wanted.n);
  const file = path.join(wanted.directory, fileName(criterion.title, wanted.n));
  if (await fs.access(file).then(() => true, () => false)) throw new Error(`${file} already exists. Rename or remove it first.`);
  return withInstalledBrowser(async (browser, launch) => {
    const code = await workingTest({ open: browser, launch }, criterion, wanted);
    const before = await checkBase(code, wanted, { open: browser, launch }, criterion);
    await fs.mkdir(wanted.directory, { recursive: true });
    await fs.writeFile(file, code, { flag: 'wx' });
    return { file, notes: [`Passes on ${wanted.url}, ${RUNS} times in a row.`, before] };
  });
}
