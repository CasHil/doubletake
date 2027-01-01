import { alsoDifferent, contradicted, inPart, overall, type Comparison, type Results, type Take, type Verdict } from '../../format/results.ts';

export const MARKER = '<!-- doubletake -->';

const MAX_TEXT = 500;
const MOST_SPOTS = 3;
const MOST_WORDS = 12;
const MOST_NAMED = 5;
const MAX_COMMENT = 60_000;
const ICONS: Record<Verdict, string> = { pass: '✅', fail: '❌', unchecked: '⚠️' };
const ALERTS: Record<Verdict, string> = { pass: 'NOTE', fail: 'CAUTION', unchecked: 'WARNING' };
const LETTER_DIGIT_OR_SPACE = /[^\p{L}\p{N} ]/gu;
const DIRECTION_MARKS = /[\u202A-\u202E\u2066-\u2069]/g;

function entity(character: string): string {
  const code = `&#${character.codePointAt(0)};`;
  return character === '@' || character === '#' ? `${code}&#8203;` : code;
}

export function plain(text: string): string {
  const line = text.replace(DIRECTION_MARKS, '').replace(/\s+/g, ' ').trim();
  const short = line.length > MAX_TEXT ? `${line.slice(0, MAX_TEXT)}…` : line;
  return short.replace(LETTER_DIGIT_OR_SPACE, entity);
}

const address = (url: string): string => new URL(url).href.replace(/["&'<>]/g, entity);

export const fileAt = (folder: string, file: string): string => address(`${folder}/${encodeURIComponent(file)}?raw=true`);

type Criterion = Results['criteria'][number];

function given({ path, options, steps }: Criterion): string {
  const page = `Given ${path ?? 'no page'}${optionsOf(options)}`;
  return [page, ...steps].map((line) => `<code>${plain(line)}</code>`).join(' · ');
}

interface Shown {
  clipsAt: string | null;
  criterion: Criterion;
}

const clip = (file: string, name: string, { clipsAt, criterion, width }: Shown & { width: number }): string =>
  clipsAt === null ? "The clip couldn't be published." : `<img src="${fileAt(clipsAt, file)}" width="${width}" alt="${name}: ${plain(criterion.title)}">`;

function cell(take: Take | null, name: string, shown: Shown): string {
  if (!take) return 'Not played.';
  if (take.clip === null) return `${ICONS.unchecked} Couldn't run.`;
  return clip(take.clip, name, { ...shown, width: shown.criterion.options.phone ? 260 : 420 });
}

function cells(shown: Shown): string {
  const { before, after, both, options } = shown.criterion;
  if (both) return `<td colspan="2">${clip(both.sideBySide, 'Before and after', { ...shown, width: options.phone ? 520 : 840 })}</td>`;
  return `<td>${cell(before, 'Before', shown)}</td><td>${cell(after, 'After', shown)}</td>`;
}

const OUTCOMES = new Map([[true, 'holds'], [false, "doesn't hold"]]);

const header = (name: string, take: Take | null): string =>
  `<th width="50%">${name}${take ? `: ${take.held === null ? "couldn't run" : OUTCOMES.get(take.held)}` : ''}</th>`;

const picture = (file: string | null, name: string, clipsAt: string | null): string =>
  file === null || clipsAt === null ? "The picture couldn't be published." : `<img src="${fileAt(clipsAt, file)}" alt="${name}">`;

const wholePage = (file: string | null, name: string, clipsAt: string | null): string[] => (file === null || clipsAt === null ? [] : [`<a href="${fileAt(clipsAt, file)}">${name}</a>`]);

const pictures = (pair: Pick<Comparison, 'before' | 'after'>, clipsAt: string | null): string =>
  `<table><tr><th width="50%">Before</th><th width="50%">After</th></tr><tr><td>${picture(pair.before, 'Before', clipsAt)}</td><td>${picture(pair.after, 'After', clipsAt)}</td></tr></table>`;

function closeUps(compared: Comparison, clipsAt: string | null, name: string): string[] {
  const { before, after, spots, moreSpots } = compared;
  const left = spots.length - MOST_SPOTS + moreSpots;
  const whole = [...wholePage(before, 'before', clipsAt), ...wholePage(after, 'after', clipsAt)];
  return [
    ...(spots.length > 0 ? spots.slice(0, MOST_SPOTS) : [compared]).flatMap((spot) => ['', pictures(spot, clipsAt)]),
    ...(left > 0 ? ['', `${left} more ${left === 1 ? 'place' : 'places'} changed.`] : []),
    ...(whole.length > 0 ? ['', `${name}: ${whole.join(' · ')}`] : []),
  ];
}

function endLines({ end }: Criterion, clipsAt: string | null): string[] {
  if (end?.look === 'unchecked') return ['', plain(end.reason ?? 'The end could not be compared.')];
  if (end?.look !== 'different') return [];
  return ['', '👀 It holds before and after, but it ends with a different picture:', ...closeUps(end, clipsAt, 'Whole picture')];
}

export const hideable = (name: string, film: string): string => `<details open><summary>${name}</summary>\n\n${film}\n\n</details>`;

function criterionLines(criterion: Criterion, clipsAt: string | null): string[] {
  const { n, title, verdict, reason, before, after } = criterion;
  const lines = ['', `#### ${ICONS[verdict]} ${n}\\. ${plain(title)}: ${verdict}`, `<sub>${given(criterion)}</sub>`];
  if (reason !== null) lines.push('', `> [!${ALERTS[verdict]}]`, `> ${plain(reason)}`);
  if (!before && after?.held === null) return lines;
  const sides = `<table><tr>${header('Before', before)}${header('After', after)}</tr>\n<tr>${cells({ clipsAt, criterion })}</tr></table>`;
  return [
    ...lines,
    '',
    clipsAt === null ? sides : hideable('Before and after clip', sides),
    ...endLines(criterion, clipsAt),
  ];
}

function heading(recorded: Results): string {
  const { criteria, none } = recorded;
  const verdict = overall(recorded);
  if (contradicted(recorded)) return `### ${ICONS[verdict]} The description says that nothing visible changes, but a page looks different`;
  if (none !== null && verdict === 'unchecked') return `### ${ICONS[verdict]} The description says that nothing visible changes, but not every page could be compared`;
  if (none !== null) return `### ${ICONS[verdict]} Nothing a visitor sees changes`;
  if (criteria.length === 0) return `### ${ICONS[verdict]} Criteria missing`;
  const count = (wanted: Verdict): number => criteria.filter((c) => c.verdict === wanted).length;
  const parts = [`${count('pass')} of ${criteria.length} criteria pass`];
  if (count('fail') > 0) parts.push(`${count('fail')} fail`);
  if (count('unchecked') > 0) parts.push(`${count('unchecked')} unchecked`);
  const also = verdict === 'pass' ? alsoLine(recorded) : null;
  return also === null ? `### ${ICONS[verdict]} ${parts.join(', ')}` : `### 👀 ${parts.join(', ')}, but more looks different\n\n${also}\n`;
}

function alsoLine(recorded: Results): string | null {
  const { pages, criteria } = alsoDifferent(recorded);
  const paths = [...new Set(pages.map(({ path }) => `<code>${plain(path)}</code>`))];
  const more = paths.length - MOST_NAMED;
  const places = [
    ...paths.slice(0, MOST_NAMED),
    ...(more > 0 ? [`${more} more ${more === 1 ? 'page' : 'pages'}`] : []),
    ...criteria.map(({ n }) => `the end of criterion ${n}`),
  ];
  return places.length > 0 ? `No new criterion covers what changed here: ${places.join(', ')}.` : null;
}

function optionsOf(options: Criterion['options']): string {
  const { locale, ...flags } = options;
  const chosen = [...Object.entries(flags).filter(([, on]) => on).map(([name]) => name), ...(locale ? [locale] : [])];
  return chosen.length > 0 ? ` (${chosen.join(', ')})` : '';
}

function iconFor(different: number, unchecked: number): string {
  if (unchecked > 0) return ICONS.unchecked;
  return different > 0 ? '👀' : ICONS.pass;
}

type PageResult = Results['pages'][number];

const SIGNS = { added: '+', removed: '-', gap: '' };

function wordLines(words: PageResult['words']): string[] {
  if (words.length === 0) return [];
  const lines = words.slice(0, MOST_WORDS).map(({ kind, text }) => `${SIGNS[kind]} ${plain(text)}`);
  return ['', `<pre lang="diff">${lines.join('\n')}</pre>`, ...(words.length > MOST_WORDS ? ['', 'More words changed than fit here.'] : [])];
}

function changedPage(alike: PageResult[], open: boolean, clipsAt: string | null): string[] {
  const [page] = alike;
  if (!page) return [];
  const { path, words } = page;
  const seen = alike.map(({ options }) => optionsOf(options).trim() || '(desktop)').join(' ');
  return [
    '', `<details${open ? ' open' : ''}><summary><code>${plain(path)}</code> ${plain(seen)}</summary>`,
    ...wordLines(words),
    ...(inPart(page) ? ['', plain(page.reason ?? '')] : []),
    ...closeUps(page, clipsAt, 'Whole page'),
    '', '</details>',
  ];
}

type Block = { lines: string[]; count: number };

function pageBlocks(recorded: Results, clipsAt: string | null): { summary: string[]; blocks: Block[] } {
  const { pages } = recorded;
  if (pages.length === 0) return { summary: [], blocks: [] };
  const looks = (wanted: PageResult['look']) => pages.filter(({ look }) => look === wanted);
  const [different, unchecked, partly] = [looks('different'), looks('unchecked'), looks('same').filter(inPart)];
  const counts = [`${different.length} of ${pages.length} compared pages look different`, ...(unchecked.length > 0 ? [`${unchecked.length} unchecked`] : []), ...(partly.length > 0 ? [`${partly.length} the same except for a part that wasn't compared`] : [])];
  const also = new Set(alsoDifferent(recorded).pages);
  const distinct = [...Map.groupBy(different.toSorted((a, b) => Number(also.has(b)) - Number(also.has(a))), ({ path, before, after }) => `${path} ${before} ${after}`).values()];
  return {
    summary: ['', `#### ${iconFor(different.length, unchecked.length + partly.length)} ${counts.join(', ')}`],
    blocks: [
      ...[...unchecked, ...partly].map((page) => ({ lines: [`- <code>${plain(page.path + optionsOf(page.options))}</code>: ${plain(page.reason ?? "couldn't be compared")}`], count: 1 })),
      ...distinct.map((alike, i) => ({ lines: changedPage(alike, i === 0, clipsAt), count: alike.length })),
    ],
  };
}

const commit = (id: string): string => `<code>${plain(id.slice(0, 7))}</code>`;

export function played({ sha, baseSha, preview }: Pick<Results, 'sha' | 'baseSha' | 'preview'>): string {
  const link = preview !== null && /^https?:\/\//.test(preview) && URL.canParse(preview) ? ` · <a href="${address(preview)}">Preview</a>` : '';
  return `<sub>Before ${baseSha === null ? 'the pull request' : commit(baseSha)}, after ${commit(sha)}${link}</sub>`;
}

function fitting(blocks: Block[], [one, many]: readonly [string, string], room: number): string[] {
  let size = 0;
  const cut = blocks.findIndex((block) => {
    size += block.lines.join('\n').length + 1;
    return size > room;
  });
  if (cut === -1) return blocks.flatMap(({ lines }) => lines);
  const omitted = blocks.slice(cut).reduce((sum, { count }) => sum + count, 0);
  return [...blocks.slice(0, cut).flatMap(({ lines }) => lines), '', `${omitted} more ${omitted === 1 ? `${one} doesn't` : `${many} don't`} fit here. results.json, next to the clips, has everything.`];
}

export function commentFor(recorded: Results, clipsAt: string | null): string {
  const lines = [MARKER, heading(recorded), played(recorded)];
  if (recorded.none !== null) lines.push('', plain(recorded.none));
  for (const problem of recorded.problems) lines.push('', `> [!${ALERTS.fail}]`, `> ${plain(problem)}`);
  const { summary, blocks } = pageBlocks(recorded, clipsAt);
  const reserved = lines.join('\n').length + summary.join('\n').length + 2;
  const criteria = fitting(recorded.criteria.map((criterion) => ({ lines: criterionLines(criterion, clipsAt), count: 1 })), ['criterion', 'criteria'], MAX_COMMENT - reserved);
  const left = MAX_COMMENT - [...lines, ...criteria, ...summary].join('\n').length;
  return `${[...lines, ...criteria, ...summary, ...fitting(blocks, ['compared page', 'compared pages'], left)].join('\n')}\n`;
}
