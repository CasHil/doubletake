import { overall, type Results, type Take, type Verdict } from '../format/results.ts';

export const MARKER = '<!-- doubletake -->';

const MAX_TEXT = 500;
const MAX_COMMENT = 60_000;
const ICONS: Record<Verdict, string> = { pass: '✅', fail: '❌', unchecked: '⚠️' };
const ALERTS: Record<Verdict, string> = { pass: 'NOTE', fail: 'CAUTION', unchecked: 'WARNING' };
const LETTER_DIGIT_OR_SPACE = /[^\p{L}\p{N} ]/gu;
const DIRECTION_MARKS = /[\u202A-\u202E\u2066-\u2069]/g;

function entity(character: string): string {
  const code = `&#${character.codePointAt(0)};`;
  return character === '@' || character === '#' ? `${code}&#8203;` : code;
}

function plain(text: string): string {
  const line = text.replace(DIRECTION_MARKS, '').replace(/\s+/g, ' ').trim();
  const short = line.length > MAX_TEXT ? `${line.slice(0, MAX_TEXT)}…` : line;
  return short.replace(LETTER_DIGIT_OR_SPACE, entity);
}

const address = (url: string): string => new URL(url).href.replace(/["&'<>]/g, entity);

type Criterion = Results['criteria'][number];

function given({ path, options, steps }: Criterion): string {
  const { locale, ...flags } = options;
  const chosen = [...Object.entries(flags).filter(([, on]) => on).map(([name]) => name), ...(locale ? [locale] : [])];
  const page = `Given ${path ?? 'no page'}${chosen.length > 0 ? ` (${chosen.join(', ')})` : ''}`;
  return [page, ...steps].map((line) => `<code>${plain(line)}</code>`).join(' · ');
}

function cell(take: Take | null, name: string, { clipsAt, criterion }: { clipsAt: string | null; criterion: Criterion }): string {
  if (!take) return criterion.options.kept ? 'Not played: this must hold before and after.' : 'Not played.';
  if (take.clip === null) return `${ICONS.unchecked} Couldn't run.`;
  if (clipsAt === null) return "The clip couldn't be published.";
  const width = criterion.options.phone ? 260 : 420;
  return `<img src="${address(`${clipsAt}/${encodeURIComponent(take.clip)}`)}" width="${width}" alt="${name}: ${plain(criterion.title)}">`;
}

const OUTCOMES = new Map([[true, 'holds'], [false, "doesn't hold"]]);

const header = (name: string, take: Take | null): string =>
  `<th width="50%">${name}${take ? `: ${take.held === null ? "couldn't run" : OUTCOMES.get(take.held)}` : ''}</th>`;

function criterionLines(criterion: Criterion, clipsAt: string | null): string[] {
  const { n, title, verdict, reason, before, after } = criterion;
  const lines = ['', `#### ${ICONS[verdict]} ${n}\\. ${plain(title)}: ${verdict}`, `<sub>${given(criterion)}</sub>`];
  if (reason !== null) lines.push('', `> [!${ALERTS[verdict]}]`, `> ${plain(reason)}`);
  if (!before && after?.held === null) return lines;
  return [
    ...lines,
    '',
    `<table><tr>${header('Before', before)}${header('After', after)}</tr>`,
    `<tr><td>${cell(before, 'Before', { clipsAt, criterion })}</td><td>${cell(after, 'After', { clipsAt, criterion })}</td></tr></table>`,
  ];
}

function heading(recorded: Results): string {
  const { criteria, none } = recorded;
  const verdict = overall(recorded);
  if (none !== null) return `### ${ICONS[verdict]} Nothing a visitor sees changes`;
  if (criteria.length === 0) return `### ${ICONS[verdict]} Criteria missing`;
  const count = (wanted: Verdict): number => criteria.filter((c) => c.verdict === wanted).length;
  const parts = [`${count('pass')} of ${criteria.length} criteria pass`];
  if (count('fail') > 0) parts.push(`${count('fail')} fail`);
  if (count('unchecked') > 0) parts.push(`${count('unchecked')} unchecked`);
  return `### ${ICONS[verdict]} ${parts.join(', ')}`;
}

const commit = (id: string): string => `<code>${plain(id.slice(0, 7))}</code>`;

function played({ sha, baseSha, preview }: Results): string {
  const link = preview !== null && /^https?:\/\//.test(preview) && URL.canParse(preview) ? ` · <a href="${address(preview)}">Preview</a>` : '';
  return `<sub>Before ${baseSha === null ? 'the pull request' : commit(baseSha)}, after ${commit(sha)}${link}</sub>`;
}

export function commentFor(recorded: Results, clipsAt: string | null): string {
  const lines = [MARKER, heading(recorded), played(recorded)];
  if (recorded.none !== null) lines.push('', plain(recorded.none));
  for (const problem of recorded.problems) lines.push('', `> [!${ALERTS.fail}]`, `> ${plain(problem)}`);
  let size = lines.join('\n').length;
  for (const [i, criterion] of recorded.criteria.entries()) {
    const next = criterionLines(criterion, clipsAt);
    size += next.join('\n').length;
    if (size > MAX_COMMENT) {
      lines.push('', `${recorded.criteria.length - i} more criteria don't fit here. They are in results.json, next to the clips.`);
      break;
    }
    lines.push(...next);
  }
  return `${lines.join('\n')}\n`;
}
