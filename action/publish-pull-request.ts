import fs from 'node:fs';
import path from 'node:path';
import { clipsFolder } from '../format/clips.ts';
import { VERSIONS_FILE, versions, type Versions } from '../format/versions.ts';
import { overall, results, type Comparison, type Results } from '../format/results.ts';
import { deleteOldClips, publishClips } from './publish/clips-store.ts';
import { annotate, runCommand } from './command.ts';
import { commentFor } from './publish/comment.ts';
import { versionsComment } from './publish/versions-comment.ts';
import { messageOf } from './errors.ts';
import { closedAt, postComment } from './publish/github.ts';
import { readPublishSettings, readPullRequest } from './settings.ts';

const settings = readPublishSettings();
const { GITHUB_REPOSITORY: repo, GITHUB_SERVER_URL: server, DOUBLETAKE_TOKEN: token, DOUBLETAKE_OUT: out } = settings;
const remote = { url: `${server}/${repo}.git`, token };
const api = settings.GITHUB_API_URL;

const picturesOf = ({ before, after, spots }: Comparison): (string | null)[] => [before, after, ...spots.flatMap((spot) => [spot.before, spot.after])];

function filesOf({ criteria, pages }: Results): string[] {
  const clips = criteria.flatMap(({ before, after, both, end }) => [before?.clip, after?.clip, both?.sideBySide, both?.stacked, ...(end ? picturesOf(end) : [])]);
  return ['results.json', ...clips, ...pages.flatMap(picturesOf)].filter((file) => typeof file === 'string').map((name) => path.join(out, path.basename(name)));
}

async function publish({ sha, files }: { sha: string; files: string[] }, pr: number): Promise<string | null> {
  try {
    const commit = await publishClips({ remote, pr, sha, files });
    return `${server}/${repo}/blob/${commit}/${clipsFolder(pr, sha)}`;
  } catch (error) {
    annotate('error', `The clips couldn't be published: ${messageOf(error)}`);
    return null;
  }
}

async function cleanUp(): Promise<void> {
  try {
    const old = await deleteOldClips({ remote, days: settings.DOUBLETAKE_KEEP_DAYS, closedAt: (pr) => closedAt({ api, token, repo, pr }) });
    if (old.length > 0) console.log(`Deleted the clips of closed pull requests: ${old.map((pr) => `#${pr}`).join(', ')}`);
  } catch (error) {
    annotate('notice', `Old clips couldn't be deleted. The next run tries again: ${messageOf(error)}`);
  }
}

function versionsToPick(): Versions | null {
  const file = path.join(out, VERSIONS_FILE);
  return fs.existsSync(file) ? versions.parse(JSON.parse(fs.readFileSync(file, 'utf8'))) : null;
}

async function publishVersions(recorded: Versions, pr: number): Promise<never> {
  const files = [VERSIONS_FILE, ...(recorded.clip ? [recorded.clip.file] : [])].map((name) => path.join(out, path.basename(name)));
  const clipsAt = await publish({ sha: recorded.sha, files }, pr);
  await postComment({ api, token, repo, pr }, versionsComment(recorded, clipsAt));
  await cleanUp();
  throw new Error('Nothing to merge yet: this pull request asks which version to build. The comment shows them.');
}

await runCommand(async () => {
  const { number: pr } = readPullRequest();
  const toPick = versionsToPick();
  if (toPick) await publishVersions(toPick, pr);
  const recorded = results.parse(JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8')));
  const clipsAt = await publish({ sha: recorded.sha, files: filesOf(recorded) }, pr);
  await postComment({ api, token, repo, pr }, commentFor(recorded, clipsAt));
  await cleanUp();
  const verdict = overall(recorded);
  if (verdict !== 'pass') throw new Error(`The criteria did not pass (${verdict}). The comment on the pull request shows why.`);
  if (clipsAt === null) process.exitCode = 1;
  else annotate('notice', 'Every criterion passes.');
});
