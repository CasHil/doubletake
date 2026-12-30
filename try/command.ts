import fs from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { plain } from '../keep/choice.ts';
import { pullRequest } from '../keep/project.ts';
import { exitCodeOf, reportOf } from './report.ts';
import { tryChange } from './try.ts';

export const TRY_USAGE = `Play the criteria on your folder as it is now, before you push.

  npx @cashil/doubletake try --body description.md

  --body <file>       a file with the criteria; without it, the description of your pull request
  --build <command>   installs and builds your app; by default the "build" in your workflow
  --start <command>   starts it on the port in $PORT; by default the "start" in your workflow
  --app <address>     where your app already runs with the change in it, instead of starting it
  --old-app <address> where it already runs without the change, instead of starting it
  --base <branch>     what to compare with; by default the main branch, where yours left it,
                      or the "base-url" in your workflow when that has one
  --out <folder>      where the clips go; by default a new temporary folder

It ends with 0 when everything passes, 1 when something fails, and 2 when something couldn't be checked or compared.
When everything passes but more looks different, it says so and also ends with 0.`;

const text = { type: 'string' } as const;
const OPTIONS = { body: text, build: text, start: text, app: text, 'old-app': text, base: text, out: text, help: { type: 'boolean', short: 'h' } } as const;

async function descriptionOfPullRequest(): Promise<string> {
  const { number, title, body } = await pullRequest(undefined).catch((error: unknown) => {
    throw new Error('There is no description to play yet. Write the criteria in a file and pass --body description.md.', { cause: error });
  });
  console.log(`Using pull request ${number}: ${plain(title)}`);
  return body ?? '';
}

export async function tryCommand(args: string[]): Promise<number> {
  const { values } = parseArgs({ args, options: OPTIONS });
  if (values.help) {
    console.log(TRY_USAGE);
    return 0;
  }
  const body = values.body === undefined ? await descriptionOfPullRequest() : await fs.readFile(values.body, 'utf8');
  const { recorded, out } = await tryChange({ ...values, body });
  console.log(`\n${reportOf(recorded, out)}`);
  return exitCodeOf(recorded);
}
