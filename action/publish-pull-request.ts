import fs from 'node:fs';
import path from 'node:path';
import { overall, results, type Comparison, type Results } from '../format/results.ts';
import { clipsFolder, publishClips } from './clips-branch.ts';
import { annotate, runCommand } from './command.ts';
import { commentFor } from './comment.ts';
import { messageOf } from './errors.ts';
import { postComment } from './github.ts';
import { readPublishSettings, readPullRequest } from './settings.ts';

const settings = readPublishSettings();
const { GITHUB_REPOSITORY: repo, GITHUB_SERVER_URL: server, DOUBLETAKE_TOKEN: token, DOUBLETAKE_OUT: out } = settings;

const picturesOf = ({ before, after, spots }: Comparison): (string | null)[] => [before, after, ...spots.flatMap((spot) => [spot.before, spot.after])];

function filesOf({ criteria, pages }: Results): string[] {
  const clips = criteria.flatMap(({ before, after, end }) => [before?.clip, after?.clip, ...(end ? picturesOf(end) : [])]);
  return ['results.json', ...clips, ...pages.flatMap(picturesOf)].filter((file) => typeof file === 'string').map((name) => path.join(out, path.basename(name)));
}

async function publish(recorded: Results, pr: number): Promise<string | null> {
  const folder = clipsFolder(pr, recorded.sha);
  try {
    const commit = await publishClips({
      remote: { url: `${server}/${repo}.git`, token },
      branch: settings.DOUBLETAKE_BRANCH,
      folder,
      files: filesOf(recorded),
      message: `Clips for #${pr} at ${recorded.sha.slice(0, 7)}`,
    });
    return `${server}/${repo}/blob/${commit}/${folder}`;
  } catch (error) {
    annotate('error', `The clips couldn't be published: ${messageOf(error)}`);
    return null;
  }
}

await runCommand(async () => {
  const { number: pr } = readPullRequest();
  const recorded = results.parse(JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8')));
  const clipsAt = await publish(recorded, pr);
  await postComment({ api: settings.GITHUB_API_URL, token, repo, pr }, commentFor(recorded, clipsAt));
  const verdict = overall(recorded);
  if (verdict !== 'pass') throw new Error(`The criteria did not pass (${verdict}). The comment on the pull request shows why.`);
  if (clipsAt === null) process.exitCode = 1;
  else annotate('notice', 'Every criterion passes.');
});
