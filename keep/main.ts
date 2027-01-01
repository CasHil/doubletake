import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { messageOf } from '../action/errors.ts';
import { TRY_USAGE, tryCommand } from '../try/command.ts';
import { VIDEO_USAGE, videoCommand } from '../video/command.ts';
import { choiceFrom, originOf, plain } from './choice.ts';
import { criteriaIn, keep } from './keep.ts';
import { configFor, pullRequest, lookAt, type Project } from './project.ts';

const EXAMPLE = 'npx @cashil/doubletake to-playwright --check 1 --app http://localhost:3000';

const USAGE = `Turn a check of a pull request into a Playwright test that stays in your repository.

  ${EXAMPLE}

  --check <number>    the check to turn into a test: its number under Criteria in the pull request
  --app <address>     where your app is running, with the change in it
  --old-app <address> where your app is running without the change, to see the test fail there
  --pr <number>       the number of the pull request; without it, the one of the branch you are on
  --body <file>       a file with the description, instead of --pr
  --setup <file>      the setup script, if the recorder has one
  --out <folder>      where the test goes; by default the testDir of your Playwright config`;

const OPTIONS = {
  check: { type: 'string' },
  app: { type: 'string' },
  'old-app': { type: 'string' },
  pr: { type: 'string' },
  body: { type: 'string' },
  setup: { type: 'string' },
  out: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} as const;

async function finish(project: Project, url: string, file: string): Promise<string[]> {
  const steps: string[] = [];
  if (project.config === null) {
    await fs.writeFile('playwright.config.ts', configFor(url, path.dirname(file).split(path.sep).join('/')), { flag: 'wx' });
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

async function descriptionFrom({ body: file, pr }: Values): Promise<string> {
  if (file !== undefined) return fs.readFile(file, 'utf8');
  const { number, title, body } = await pullRequest(pr);
  console.error(`Using pull request ${number}: ${plain(title)}\n`);
  return body ?? '';
}

async function toPlaywright(values: Values): Promise<void> {
  const baseUrl = values['old-app'] === undefined ? null : originOf('--old-app', values['old-app']);
  const body = await descriptionFrom(values);
  const { n, url } = choiceFrom(criteriaIn(body), { check: values.check, app: values.app });
  const project = await lookAt('.');
  const setup = values.setup === undefined ? null : path.resolve(values.setup);
  const { file, notes } = await keep({ body, n, url, baseUrl, setup, directory: path.resolve(values.out ?? project.tests) });
  const written = path.relative('.', file);
  console.log([`Wrote ${written}`, '', ...[...notes, ...(await finish(project, url, written))].map((line) => `- ${line}`)].join('\n'));
}

async function main(): Promise<void> {
  if (process.argv[2] === 'try') {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => process.exit(1));
    process.exitCode = await tryCommand(process.argv.slice(3)).catch((error: unknown) => {
      console.error(messageOf(error));
      return 2;
    });
    return;
  }
  if (process.argv[2] === 'video') {
    await videoCommand(process.argv.slice(3));
    return;
  }
  const { values, positionals: [command, ...others] } = read();
  if (command === 'to-playwright' && others.length === 0 && !values.help) {
    await toPlaywright(values);
    return;
  }
  console.log(`${TRY_USAGE}\n\n\n${VIDEO_USAGE}\n\n\n${USAGE}`);
  process.exitCode = values.help ? 0 : 1;
}

await main().catch((error: unknown) => {
  console.error(messageOf(error));
  process.exitCode = 1;
});
