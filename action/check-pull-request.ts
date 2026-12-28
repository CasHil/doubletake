import fs from 'node:fs';
import { annotate, runCommand } from './command.ts';
import { messageOf } from './errors.ts';
import { readDescription } from './publish/github.ts';
import { readCheckSettings, readPullRequest } from './settings.ts';

await runCommand(async () => {
  const { number: pr, sha } = readPullRequest();
  const { GITHUB_API_URL: api, GITHUB_REPOSITORY: repo, DOUBLETAKE_TOKEN: token, DOUBLETAKE_DESCRIPTION: file } = readCheckSettings();
  fs.rmSync(file, { force: true });
  try {
    fs.writeFileSync(file, await readDescription({ api, token, repo, pr }));
  } catch (error) {
    annotate('notice', `Playing the description from the start of this run, because the current one couldn't be read: ${messageOf(error)}`);
  }
  console.log(`Playing the criteria of #${pr} at ${sha}.`);
});
