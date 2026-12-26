import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { messageOf } from '../action/errors.ts';
import { keep } from './keep.ts';
import { configFor, descriptionOf, lookAt, type Project } from './project.ts';

const USAGE = `Turn a criterion of a pull request into a Playwright test.

  doubletake keep <number> --url <address> [options]

  --url <address>       where the new version runs, such as http://localhost:3000
  --base-url <address>  where the old version runs, to see the test fail there
  --pr <number>         the pull request; by default the one of this branch
  --body <file>         a file with the description, instead of --pr
  --setup <file>        the setup script, if the recorder has one
  --out <folder>        where the test goes; by default the testDir of your Playwright config`;

const OPTIONS = {
  url: { type: 'string' },
  'base-url': { type: 'string' },
  pr: { type: 'string' },
  body: { type: 'string' },
  setup: { type: 'string' },
  out: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} as const;

function originOf(name: string, address: string): string {
  if (!/^https?:\/\//.test(address) || !URL.canParse(address)) throw new Error(`--${name} needs a full address, such as http://localhost:3000.`);
  return new URL(address).origin;
}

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

async function keepOne(number: string, values: Values & { url: string }): Promise<void> {
  const url = originOf('url', values.url);
  const baseUrl = values['base-url'] === undefined ? null : originOf('base-url', values['base-url']);
  const body = values.body === undefined ? await descriptionOf(values.pr) : await fs.readFile(values.body, 'utf8');
  const project = await lookAt('.');
  const setup = values.setup === undefined ? null : path.resolve(values.setup);
  const { file, notes } = await keep({ body, n: Number(number), url, baseUrl, setup, directory: path.resolve(values.out ?? project.tests) });
  const written = path.relative('.', file);
  console.log([`Wrote ${written}`, '', ...[...notes, ...(await finish(project, url, written))].map((line) => `- ${line}`)].join('\n'));
}

async function main(): Promise<void> {
  const { values, positionals: [command, number = ''] } = read();
  if (command === 'keep' && /^[1-9]\d*$/.test(number) && values.url !== undefined && !values.help) {
    await keepOne(number, { ...values, url: values.url });
    return;
  }
  console.log(USAGE);
  process.exitCode = values.help ? 0 : 1;
}

await main().catch((error: unknown) => {
  console.error(messageOf(error));
  process.exitCode = 1;
});
