import { criterionOf, withPicked, type Versions } from '../../format/versions.ts';
import type { App } from './feed.ts';
import type { Outcome } from './github.ts';
import { readRecording, type Commit } from './proof.ts';
import { tell } from './sendback.ts';

type Version = Versions['versions'][number];

export interface Pick {
  letter: Version['letter'] | null;
  remark: string;
}

const paragraphs = (...all: string[]): string => all.filter(Boolean).join('\n\n');

const toBuild = (picked: Version, remark: string): string => paragraphs(
  `Build version ${picked.letter}, "${picked.title}".`,
  remark && `Change this about it: ${remark}`,
  'Build it properly and take out the other versions. Then put this in the description, in place of the "## Versions" section, with the page and the steps as they end up:',
  `\`\`\`\n${criterionOf(picked)}\n\`\`\``,
);

const toKeep = (remark: string): string => paragraphs('Keep it as it is now: none of the versions.', remark && `What was missing: ${remark}`, remark ? 'Make new versions, or close this pull request.' : 'Close this pull request.');

export async function pick(app: App, target: Commit, { letter, remark }: Pick): Promise<Outcome> {
  const { proof } = await readRecording(app.github, target);
  const picked = proof.kind === 'versions' ? proof.versions.versions.find((version) => version.letter === letter) : undefined;
  if (proof.kind !== 'versions' || (letter !== null && !picked)) return { ok: false, stale: true, message: `#${target.number} doesn't ask for this version any more.` };
  const text = remark.trim();
  return picked
    ? tell(app, target, { title: `Picked ${picked.letter} in review`, reason: toBuild(picked, text), done: `Picked ${picked.letter}. It comes back here once it is built.`, describe: (body) => withPicked(body, picked) })
    : tell(app, target, { title: 'Picked none in review', reason: toKeep(text), done: `#${target.number} stays as it is now.` });
}
