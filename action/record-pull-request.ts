import path from 'node:path';
import { parseVersions } from '../format/versions.ts';
import { runCommand } from './command.ts';
import { pagesFrom } from './compare/pages.ts';
import { recordVersions } from './record-versions.ts';
import { record } from './record.ts';
import { readPullRequest, readRecordSettings, setupFile, startFor } from './settings.ts';

await runCommand(async () => {
  const { body, sha, baseSha } = readPullRequest();
  const settings = readRecordSettings();
  const recording = {
    sha,
    baseSha,
    preview: settings.DOUBLETAKE_PR_URL,
    base: startFor('base', settings),
    pr: startFor('pr', settings),
    setup: setupFile(settings),
    out: path.resolve(settings.DOUBLETAKE_OUT),
  };
  const asked = parseVersions(body);
  if (asked) await recordVersions({ ...recording, asked });
  else await record({ ...recording, body, pages: pagesFrom(settings.DOUBLETAKE_PAGES) });
});
