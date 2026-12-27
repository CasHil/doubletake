import { sectionsShown } from './shown.ts';

const SOFT_LIMIT = 3;
export const ALLOW_MORE = '<!-- doubletake: allow-more -->';
const FLAGS = ['phone', 'dark', 'kept'] as const;
type Flag = (typeof FLAGS)[number];
const isFlag = (option: string): option is Flag => FLAGS.some((known) => known === option);
const LOCALE = /^[a-z]{2}(?:-[a-z]{2})?$/i;
const GIVEN = /^(?:Page:|Given\b(?:\s+page\b)?)\s*(.*)$/i;
const PATH_AND_OPTIONS = /^(?:`([^`\s]+)`|([^`\s]*[^`\s)]))(?:\s+\(([^)]*)\))?$/;
const NONE = /^None[:.]\s*([^\n]+)/i;
const NONE_ANYWHERE = /^[ \t]*None[:.]/im;
const PLACEHOLDER = /^<.*>$/;
const HEADING = /^##\s+Criteria\s*$/;
const NEVER_CLOSED = 'A code block (```) or a comment (<!--) in or above the criteria is never closed, so GitHub shows no list below it. Close it.';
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

function readPage(current: AppPage, written: string): void {
  const page = written.match(PATH_AND_OPTIONS);
  if (!page) {
    current.error ??= `"${written}" isn't a page Doubletake can open. Write the path, a space and then any options in brackets: /pricing (phone, dark). Put a path that has brackets of its own in backticks.`;
    return;
  }
  const path = page[1] ?? page[2] ?? '';
  if (current.path !== null) current.error ??= `A second page, "${path}". Give each criterion its own number, or open the next page with ${STEPS['go to'].example}.`;
  current.path = path;
  const options = (page[3] ?? '').split(',').map((o) => o.trim()).filter(Boolean);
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
  if (page) readPage(current, page[1] ?? '');
  else if (step) readStep(current, step[1] ?? '');
}

function checkPath(c: AppPage): void {
  if (!c.path) c.error ??= 'No "Given" line with the page to open.';
  else if (!c.path.startsWith('/') || c.path.startsWith('//')) c.error ??= `Page "${c.path}" should be a path in the app, starting with one /.`;
}

export function parsePage(line: string): AppPage {
  const page: AppPage = { path: null, options: {}, error: null };
  readPage(page, line.trim());
  checkPath(page);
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

export function parseCriteria(body = ''): ParsedCriteria {
  const text = body.replace(/\r\n/g, '\n');
  const { sections: [section, second], hidesRest } = sectionsShown(text, HEADING);
  if (hidesRest) return noCriteria(NEVER_CLOSED);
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
