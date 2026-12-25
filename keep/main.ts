import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { messageOf } from '../action/errors.ts';
import { choose, originOf, withTerminal } from './ask.ts';
import { criteriaIn, keep } from './keep.ts';
import { configFor, descriptionOf, lookAt, type Project } from './project.ts';

const USAGE = `Turn a criterion of a pull request into a Playwright test that stays in your repository.

  npx @cashil/doubletake to-playwright

It lists the criteria of the pull request of this branch, and asks which one you want and where
your app is running. In a script, say both:

  npx @cashil/doubletake to-playwright --criterion 1 --app-url http://localhost:3000

  --criterion <number>     which criterion, counted from the top of the list
  --app-url <address>      where your app is running, with the change in it
  --old-app-url <address>  where your app is running without the change, to see the test fail there
  --pr <number>            another pull request than the one of this branch
  --body <file>            a file with the description, instead of --pr
  --setup <file>           the setup script, if the recorder has one
  --out <folder>           where the test goes; by default the testDir of your Playwright config`;

const COMMANDS = ['to-playwright', 'keep'];

const OPTIONS = {
  criterion: { type: 'string' },
  'app-url': { type: 'string' },
  'old-app-url': { type: 'string' },
  url: { type: 'string' },
  'base-url': { type: 'string' },
  pr: { type: 'string' },
  body: { type: 'string' },
  setup: { type: 'string' },
  out: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} as const;

async function finish(project: Project, url: string, file: string): Promise<string[]> {
  const steps: string[] = [];
  if (project.config === null) {
    await fs.writeFile('playwright.config.ts', configFor(url), { flag: 'wx' });
    steps.push(`There was no Playwright config, so playwright.config.ts is new too. It expects the app at ${url}.`);
  } else if (!project.hasBaseURL) {
    steps.push(`Add this under "use" in ${project.config}, or the test can't open the app: baseURL: '${url}'`);
  }
  if (!project.installed) steps.push('Install Playwright: npm install --save-dev @playwright/test && npx playwright install chromium');
  steps.push(`Run it while the app runs: npx playwright test ${file.split(path.sep).join('/')}`);
  return steps;
}

const read = () => parseArgs({ options: OPTIONS, allowPositionals: true });
type Values = ReturnType<typeof read>['values'];

async function toPlaywright(number: string | undefined, values: Values): Promise<void> {
  const old = values['old-app-url'] ?? values['base-url'];
  const baseUrl = old === undefined ? null : originOf('--old-app-url', old);
  const body = values.body === undefined ? await descriptionOf(values.pr) : await fs.readFile(values.body, 'utf8');
  const given = { criterion: values.criterion ?? number, appUrl: values['app-url'] ?? values.url };
  const { n, url } = await withTerminal((ask) => choose(criteriaIn(body), given, ask));
  const project = await lookAt('.');
  const setup = values.setup === undefined ? null : path.resolve(values.setup);
  console.error(`Playing criterion ${n} on ${url}. This can take a minute.`);
  const { file, notes } = await keep({ body, n, url, baseUrl, setup, directory: path.resolve(values.out ?? project.tests) });
  const written = path.relative('.', file);
  console.log([`Wrote ${written}`, '', ...[...notes, ...(await finish(project, url, written))].map((line) => `- ${line}`)].join('\n'));
}

async function main(): Promise<void> {
  const { values, positionals: [command = '', number] } = read();
  if (COMMANDS.includes(command) && !values.help) {
    await toPlaywright(number, values);
    return;
  }
  console.log(USAGE);
  process.exitCode = values.help ? 0 : 1;
}

await main().catch((error: unknown) => {
  console.error(messageOf(error));
  process.exitCode = 1;
});
