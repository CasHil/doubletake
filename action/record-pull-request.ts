import path from 'node:path';
import { runCommand } from './command.ts';
import { pagesFrom } from './compare/pages.ts';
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
    pages: pagesFrom(settings.DOUBLETAKE_PAGES),
    out: path.resolve(settings.DOUBLETAKE_OUT),
  });
});
