import { withoutExamples, withoutHiddenComments } from './comments.ts';

const SOFT_LIMIT = 3;
export const ALLOW_MORE = '<!-- doubletake: allow-more -->';
const FLAGS = ['phone', 'dark', 'kept'] as const;
type Flag = (typeof FLAGS)[number];
const isFlag = (option: string): option is Flag => FLAGS.some((known) => known === option);
const LOCALE = /^[a-z]{2}(?:-[a-z]{2})?$/i;
const GIVEN = /^(?:Page:|Given(?:\s+page)?)\s*(\S+)(?:\s*\(([^)]*)\))?\s*$/i;
const NONE = /^None[:.]\s*([^\n]+)/i;
const NONE_ANYWHERE = /^[ \t]*None[:.]/im;
const PLACEHOLDER = /^<.*>$/;
const HEADING = /^##\s+Criteria\s*$/m;
const NEVER_CLOSED = 'A code block (```) in or above the criteria is never closed, so GitHub shows what follows as code. Close it.';
const NONE_EXAMPLE = 'None: <why nothing a visitor sees changes>';
const KEYWORD = /^(?:when|then|and)\s+/i;

export type PageOptions = Partial<Record<Flag, boolean>> & { locale?: string };

export interface AppPage {
  path: string | null;
  options: PageOptions;
  error: string | null;
}

export interface Criterion extends AppPage {
  title: string;
  steps: Step[];
}

interface ParsedCriteria {
  criteria: Criterion[];
  problems: string[];
  none: string | null;
}

function readOption(current: AppPage, option: string): void {
  const word = option.toLowerCase();
  if (isFlag(word)) current.options[word] = true;
  else if (LOCALE.test(option)) current.options.locale = option;
  else current.error ??= `Unknown page option "${option}" (known: ${FLAGS.join(', ')}, or a language like nl or pt-BR).`;
}

function readPage(current: AppPage, page: RegExpMatchArray): void {
  current.path = (page[1] ?? '').replace(/^`|`$/g, '');
  const options = (page[2] ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  for (const option of options) readOption(current, option);
}

function readStep(current: Criterion, text: string): void {
  const parsed = parseStep(text);
  if ('error' in parsed) current.error ??= parsed.error;
  else current.steps.push(parsed);
}

function readLine(criteria: Criterion[], line: string): void {
  const title = line.match(/^\d+[.)]\s+(.*)$/);
  if (title) {
    criteria.push({ title: (title[1] ?? '').replace(/\*\*/g, '').trim(), path: null, options: {}, steps: [], error: null });
    return;
  }
  const current = criteria.at(-1);
  if (!current) return;
  const page = line.match(GIVEN);
  const step = line.match(/^[-*]\s+(.*)$/);
  if (page) readPage(current, page);
  else if (step) readStep(current, step[1] ?? '');
}

function checkPath(c: AppPage): void {
  if (!c.path) c.error ??= 'No "Given" line with the page to open.';
  else if (!c.path.startsWith('/') || c.path.startsWith('//')) c.error ??= `Page "${c.path}" should be a path in the app, starting with one /.`;
}

export function parsePage(line: string): AppPage {
  const page: AppPage = { path: null, options: {}, error: null };
  const match = `Given ${line}`.match(GIVEN);
  if (match) readPage(page, match);
  else page.error = `"${line}" isn't a page. Write a path, with options in brackets if you need them.`;
  if (match) checkPath(page);
  return page;
}

function checkCriterion(c: Criterion): void {
  checkPath(c);
  if (c.steps.length === 0) c.error ??= 'No steps.';
}

function countProblems(count: number, text: string): string[] {
  if (count === 0) return [`The "## Criteria" section has no numbered criteria. Number them, or write "${NONE_EXAMPLE}" when nothing a visitor sees changes.`];
  if (count > SOFT_LIMIT && !text.includes(ALLOW_MORE)) {
    return [
      `${count} criteria: looks like two changes, so split the PR. ` +
        `If it really is one change, add ${ALLOW_MORE} to the description.`,
    ];
  }
  return [];
}

const noCriteria = (problem: string): ParsedCriteria => ({ criteria: [], problems: [problem], none: null });

function readSection(section: string, text: string): ParsedCriteria {
  const criteria: Criterion[] = [];
  for (const line of section.split('\n').map((raw) => raw.trim()).filter(Boolean)) readLine(criteria, line);
  criteria.forEach(checkCriterion);
  if (criteria.length > 0 && NONE_ANYWHERE.test(section)) return { criteria, problems: ['The "## Criteria" section has both a numbered list and a "None:" line. Remove one of them.'], none: null };
  const reason = section.trim().match(NONE)?.[1]?.trim();
  if (reason === undefined) return { criteria, problems: countProblems(criteria.length, text), none: null };
  return PLACEHOLDER.test(reason) ? noCriteria('"None:" still has the example text. Write the reason, or write criteria.') : { criteria, problems: [], none: reason };
}

const hidesCriteria = (kept: string, unclosed: string): boolean => unclosed !== '' && (HEADING.test(unclosed) || HEADING.test(kept.match(/^##\s.*$/gm)?.at(-1) ?? ''));

export function parseCriteria(body = ''): ParsedCriteria {
  const text = body.replace(/\r\n/g, '\n');
  const { kept, unclosed } = withoutExamples(withoutHiddenComments(text));
  if (hidesCriteria(kept, unclosed)) return noCriteria(NEVER_CLOSED);
  const [section, second] = [...kept.matchAll(/^##\s+Criteria\s*(?:\n|(?![\s\S]))([\s\S]*?)(?=^##\s|(?![\s\S]))/gm)].map((match) => match[1] ?? '');
  if (section === undefined) return noCriteria(`No "## Criteria" section in the description. Add one, or write "${NONE_EXAMPLE}" under it when nothing a visitor sees changes.`);
  if (second !== undefined) return noCriteria('The description has more than one "## Criteria" section. Put all criteria in one.');
  return readSection(section, text);
}

const quoted = (s: string): string[] => [...s.matchAll(/"([^"]*)"|“([^”]*)”/g)].map((m) => m[1] ?? m[2] ?? '');

const STEPS = {
  'go to': { args: 1, example: 'go to "/pricing"' },
  click: { args: 1, example: 'click "Copy"' },
  hover: { args: 1, example: 'hover "Copy"' },
  type: { args: 2, example: 'type "hello" into "Search"' },
  choose: { args: 2, example: 'choose "Large" from "Size"' },
  press: { args: 1, example: 'press "Enter"' },
  'scroll to': { args: 1, example: 'scroll to "Get in touch"' },
  see: { args: 1, example: 'see "Copied"' },
  'see picture': { args: 1, example: 'see picture "hero-dark"' },
  'not see': { args: 1, example: 'not see "Copied"' },
  wait: { args: 0, example: 'wait 1s' },
} as const;

type Verb = keyof typeof STEPS;
const isVerb = (word: string): word is Verb => word in STEPS;

export type Step =
  | { verb: 'wait'; args: [number]; source: string }
  | { verb: Exclude<Verb, 'wait'>; args: string[]; source: string };

export function parseStep(source: string): Step | { error: string } {
  const s = source.trim().replace(/`/g, '"').replace(KEYWORD, '');
  const verb = Object.keys(STEPS)
    .filter(isVerb)
    .toSorted((a, b) => b.length - a.length)
    .find((v) => s.toLowerCase().startsWith(v + ' ') || s.toLowerCase() === v);
  if (!verb) {
    return { error: `Unknown step "${source}". Known: ${Object.values(STEPS).map((v) => v.example).join('; ')}.` };
  }
  if (verb === 'wait') {
    const m = s.match(/(\d+(?:\.\d+)?)\s*(ms|s)\b/i);
    if (!m) return { error: `"${source}": write the wait as "wait 1s" or "wait 500ms".` };
    const ms = Math.min(5000, Number(m[1]) * ((m[2] ?? '').toLowerCase() === 's' ? 1000 : 1));
    return { verb, args: [ms], source };
  }
  const args = quoted(s.slice(verb.length));
  if (args.length !== STEPS[verb].args) {
    return { error: `"${source}": put the text in quotes, like ${STEPS[verb].example}.` };
  }
  return { verb, args, source };
}
