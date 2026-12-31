import path from 'node:path';
import { alsoDifferent, contradicted, overall, type Comparison, type Results, type Verdict } from '../format/results.ts';
import type { Versions } from '../format/versions.ts';
import { plain } from '../keep/choice.ts';

const SIGNS: Record<Verdict, string> = { pass: '✓', fail: '✗', unchecked: '?' };
const EXIT_CODES: Record<Verdict, number> = { pass: 0, fail: 1, unchecked: 2 };

const comparedAll = ({ criteria, pages }: Results): boolean => [...pages, ...criteria.map(({ end }) => end)].every((compared) => compared?.look !== 'unchecked');

export function exitCodeOf(recorded: Results): number {
  if (contradicted(recorded)) return EXIT_CODES.fail;
  const verdict = overall(recorded);
  return EXIT_CODES[verdict === 'pass' && !comparedAll(recorded) ? 'unchecked' : verdict];
}

type Criterion = Results['criteria'][number];
type FileAt = (file: string) => string;

const picturesOf = ({ before, after }: Pick<Comparison, 'before' | 'after'>, at: FileAt): string[] =>
  [...(before === null ? [] : [`   Before: ${at(before)}`]), ...(after === null ? [] : [`   After: ${at(after)}`])];

function criterionLines({ n, title, verdict, reason, before, after, both, end }: Criterion, at: FileAt): string[] {
  const clips = both ? [both.sideBySide] : [before?.clip, after?.clip].filter((clip) => typeof clip === 'string');
  return [
    `${SIGNS[verdict]} ${n}. ${plain(title)}: ${verdict}`,
    ...(reason === null ? [] : [`   ${plain(reason)}`]),
    ...clips.map((clip) => `   Clip: ${at(clip)}`),
    ...(end?.look === 'different' ? ['   It holds before and after, but ends with a different picture.', ...picturesOf(end, at)] : []),
    ...(end?.look === 'unchecked' ? [`   ${plain(end.reason ?? "The end couldn't be compared.")}`] : []),
  ];
}

function optionsOf({ locale, ...flags }: Criterion['options']): string {
  const chosen = [...Object.entries(flags).filter(([, on]) => on).map(([name]) => name), ...(locale ? [locale] : [])];
  return chosen.length > 0 ? ` (${chosen.join(', ')})` : '';
}

function pageLines({ path: address, options, look, reason, ...pictures }: Results['pages'][number], at: FileAt): string[] {
  if (look === 'same') return [];
  const page = address + optionsOf(options);
  if (look === 'unchecked') return [`? ${page} couldn't be compared: ${plain(reason ?? 'no reason given')}`];
  return [`! ${page} looks different.`, ...picturesOf(pictures, at)];
}

function headline(recorded: Results): string {
  const { criteria, none, problems } = recorded;
  if (contradicted(recorded)) return 'The description says that nothing visible changes, but a page looks different.';
  if (none !== null) return overall(recorded) === 'pass' ? 'Nothing a visitor sees changes.' : "Not every page could be compared, so it isn't sure that nothing visible changes.";
  if (problems.length > 0) return problems.map(plain).join('\n');
  const also = alsoDifferent(recorded);
  const more = overall(recorded) === 'pass' && also.pages.length + also.criteria.length > 0 ? ', but more looks different' : '';
  const uncompared = comparedAll(recorded) ? '' : ' Not everything could be compared.';
  return `${criteria.filter(({ verdict }) => verdict === 'pass').length} of ${criteria.length} criteria pass${more}.${uncompared}`;
}

export function reportOf(recorded: Results, out: string): string {
  const at: FileAt = (file) => path.join(out, file);
  const blocks = [...recorded.criteria.map((criterion) => criterionLines(criterion, at)), ...recorded.pages.map((page) => pageLines(page, at))];
  return [headline(recorded), ...blocks.filter((lines) => lines.length > 0).map((lines) => lines.join('\n'))].join('\n\n');
}

function verdictOf({ held }: Versions['now']): Verdict {
  if (held === null) return 'unchecked';
  return held ? 'pass' : 'fail';
}

export function versionsExitCode({ clip, now, versions }: Versions): number {
  const verdicts = versions.map(verdictOf);
  if (verdicts.includes('fail')) return EXIT_CODES.fail;
  return EXIT_CODES[clip === null || now.held === null || verdicts.includes('unchecked') ? 'unchecked' : 'pass'];
}

const lineOf = (name: string, take: Versions['now']): string => `${SIGNS[verdictOf(take)]} ${name}${take.error === null ? '' : `: ${plain(take.error)}`}`;

export function versionsReport(recorded: Versions, out: string): string {
  const { clip, now, problems, versions } = recorded;
  const lines = [...(now.held === null ? [lineOf('Now', now)] : []), ...versions.map((version) => lineOf(`${version.letter}. ${plain(version.title)}`, version))];
  return [`${versions.length} versions to pick from.`, clip === null ? ['There is no clip of them.', ...problems.map(plain)].join('\n') : `Clip: ${path.join(out, clip.file)}`, lines.join('\n')].join('\n\n');
}
