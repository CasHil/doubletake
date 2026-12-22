import path from 'node:path';
import { runCommand } from './command.ts';
import { record } from './record.ts';
import { readPullRequest, readRecordSettings, setupFile, startFor } from './settings.ts';

await runCommand(async () => {
  const { body, sha, baseSha } = readPullRequest();
  const settings = readRecordSettings();
  await record({
    body,
    sha,
    baseSha,
    preview: settings.DOUBLETAKE_PR_URL,
    base: startFor('base', settings),
    pr: startFor('pr', settings),
    setup: setupFile(settings),
    out: path.resolve(settings.DOUBLETAKE_OUT),
  });
});
