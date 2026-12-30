import type { Versions } from '../../format/versions.ts';
import { fileAt, MARKER, plain, played } from './comment.ts';

const oneOf = new Intl.ListFormat('en', { type: 'disjunction' });

function clipOf({ clip, phone, versions }: Versions, clipsAt: string | null): string {
  if (clip === null) return 'There is no clip of the versions.';
  if (clipsAt === null) return "The clip couldn't be published.";
  const named = versions.map(({ letter, title }) => `${letter}: ${plain(title)}`).join(', ');
  return `<img src="${fileAt(clipsAt, clip.file)}" width="${phone ? 520 : 840}" alt="Now, and ${named}">`;
}

function failures({ versions }: Versions): string[] {
  return versions.filter(({ held }) => held !== true).map(({ letter, title, held, error }) =>
    `> ${held === null ? '⚠️' : '❌'} ${letter}, ${plain(title)}: ${plain(error ?? "It couldn't be played.")}`);
}

export function versionsComment(recorded: Versions, clipsAt: string | null): string {
  const { problems, versions } = recorded;
  const failed = failures(recorded);
  const heading = problems.length > 0 ? '### ❌ The versions can\'t be compared yet' : `### Pick a version: ${oneOf.format(versions.map(({ letter }) => letter))}`;
  return `${[
    MARKER, heading, played(recorded),
    ...problems.flatMap((problem) => ['', '> [!CAUTION]', `> ${plain(problem)}`]),
    ...(problems.length > 0 ? [] : ['', clipOf(recorded, clipsAt), ...(failed.length > 0 ? ['', failed.join('\n>\n')] : [])]),
    ...(problems.length > 0 ? [] : ['', 'Answer with a letter, and with what you want to change. That version is then built, and shown here before and after. Until then there is nothing to merge.']),
  ].join('\n')}\n`;
}
