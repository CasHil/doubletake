import { runCommand } from './command.ts';
import { readPullRequest } from './settings.ts';

await runCommand(() => {
  const { number, sha } = readPullRequest();
  console.log(`Playing the criteria of #${number} at ${sha}.`);
});
