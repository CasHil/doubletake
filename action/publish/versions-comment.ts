import type { Versions } from '../../format/versions.ts';
import { fileAt, hideable, MARKER, plain, played } from './comment.ts';

const oneOf = new Intl.ListFormat('en', { type: 'disjunction' });

const filmed = (versions: Versions['versions']): Versions['versions'] => versions.filter(({ place }) => place !== null);

function clipOf({ clip, phone, now, versions }: Versions, clipsAt: string | null): string {
  if (clip === null) return 'There is no clip of the versions.';
  if (clipsAt === null) return "The clip couldn't be published.";
  const named = [...(now.place ? ['Now'] : []), ...filmed(versions).map(({ letter, title }) => `${letter}: ${plain(title)}`)].join(', ');
  return hideable('Clip of the versions', `<img src="${fileAt(clipsAt, clip.file)}" width="${phone ? 520 : 840}" alt="${named}">`);
}

function failures({ now, versions }: Versions): string[] {
  const missing = now.held === null ? [{ ...now, name: 'Now' }] : [];
  const failed = versions.filter(({ held }) => held !== true).map((version) => ({ ...version, name: `${version.letter}, ${plain(version.title)}` }));
  return [...missing, ...failed].map(({ name, held, error }) => `> ${held === null ? '⚠️' : '❌'} ${name}: ${plain(error ?? "It couldn't be played.")}`);
}

export function versionsComment(recorded: Versions, clipsAt: string | null): string {
  const { problems, versions } = recorded;
  const failed = failures(recorded);
  const canPick = problems.length === 0 && recorded.clip !== null && clipsAt !== null && filmed(versions).length > 0;
  const heading = canPick ? `### Pick a version: ${oneOf.format(filmed(versions).map(({ letter }) => letter))}` : '### ❌ The versions can\'t be compared yet';
  return `${[
    MARKER, heading, played(recorded),
    ...problems.flatMap((problem) => ['', '> [!CAUTION]', `> ${plain(problem)}`]),
    ...(problems.length > 0 ? [] : ['', clipOf(recorded, clipsAt), ...(failed.length > 0 ? ['', failed.join('\n>\n')] : [])]),
    ...(canPick ? ['', 'Answer with a letter, and with what you want to change. That version is then built, and shown here before and after. Until then there is nothing to merge.'] : []),
  ].join('\n')}\n`;
}
