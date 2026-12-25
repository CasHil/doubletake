import path from 'node:path';
import { runCommand } from './command.ts';
import { pagesFrom } from './pages.ts';
import { record } from './record.ts';
import { appOfMany, readPullRequest, readRecordSettings, setupFile, startFor } from './settings.ts';

await runCommand(async () => {
  const { body, sha, baseSha } = readPullRequest();
  const settings = readRecordSettings();
  await record({
    app: appOfMany(settings.DOUBLETAKE_APP, settings.DOUBLETAKE_APPS),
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
