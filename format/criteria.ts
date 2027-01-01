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
const NONE_EXAMPLE = 'None: <why nothing a visitor sees changes>';
const PLACEHOLDER = /^<.*>$/;
const HEADING = /^##\s+Criteria\s*$/;
export const neverClosed = (what: string): string => `A code block (\`\`\`) or a comment (<!--) in or above the ${what} is never closed, so GitHub shows no list below it. Close it.`;
const TITLE = /^(?:#+\s+)?(?:\*\*|__)?\d+[.)]\s+(.*)$/;
const BULLET = /^[-*+]\s+(.*)$/;
const NOT_WORDS = /^(?:<\/?[a-z]|(?:-{3,}|_{3,}|\*{3,}|={3,})$|!\[|https?:\/\/)/i;
const NON_TEXT = /^(?:(?:-{3,}|_{3,}|\*{3,}|={3,})$|!\[|https?:\/\/)/;
const TAG = /<\/?[a-z][^>]*(?:>|$)/i;
const OTHER_BLOCK = /^[#>|]/;
const DECORATION = /^[^\p{L}\p{N}/]+/u;
const IN_QUOTES = /["“”]/;
const UNREAD_PAGE = /^(?:Page:|Given\b)/i;
export const KEYWORD = /^(?:when|then|and|but)\b[^\p{L}\p{N}"“`]+/iu;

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

const looksLikeStep = (words: string): boolean => IN_QUOTES.test(words) || KEYWORD.test(words) || verbOf(words) !== null;
const startsSomething = (line: string): boolean => [TITLE, GIVEN, BULLET, NOT_WORDS, OTHER_BLOCK].some((kind) => kind.test(line));

const namesStep = (words: string): boolean => verbOf(words.replace(KEYWORD, '')) !== null;
const startsSentence = (words: string): boolean => /^\p{Lu}/u.test(words);
const isLooseBullet = (words: string): boolean => UNREAD_PAGE.test(words) || namesStep(words) || (KEYWORD.test(words) && IN_QUOTES.test(words));

function isLooseLine(words: string): boolean {
  if (UNREAD_PAGE.test(words)) return startsSentence(words) || /\s`?\//.test(words);
  if (namesStep(words) && IN_QUOTES.test(words)) return true;
  return KEYWORD.test(words) && startsSentence(words) && (namesStep(words) || IN_QUOTES.test(words));
}

function isLoose(line: string): boolean {
  const bullet = line.match(BULLET)?.[1];
  return bullet === undefined ? isLooseLine(wordsOf(line)) : isLooseBullet(wordsOf(bullet));
}

function joinWrapped(section: string): string[] {
  const joined: string[] = [];
  let open = false;
  for (const line of section.split('\n').map((raw) => raw.trim())) {
    if (open && line !== '' && !startsSomething(line)) joined.push(`${joined.pop()} ${line}`);
    else joined.push(line);
    open = line !== '' && (BULLET.test(line) || (open && !startsSomething(line)));
  }
  return joined.filter(Boolean);
}

const wordsOf = (line: string): string => (NON_TEXT.test(line) ? '' : line.split(TAG).join('').replace(/[*_]/g, '').trim().replace(DECORATION, ''));

function readLine(current: Criterion, line: string): void {
  const page = line.match(GIVEN);
  const step = line.match(BULLET);
  const words = wordsOf(line);
  if (page) readPage(current, page[1] ?? '');
  else if (step) readStep(current, step[1] ?? '');
  else if (UNREAD_PAGE.test(words)) current.error ??= `"${line}" isn't a page Doubletake can open. Write it like Given /pricing (phone, dark).`;
  else if (looksLikeStep(words)) current.error ??= `"${line}": start each step with a dash, like - ${STEPS.see.example}.`;
}

function readCriteria(section: string): { criteria: Criterion[]; problems: string[] } {
  const criteria: Criterion[] = [];
  const loose: string[] = [];
  for (const line of joinWrapped(section)) {
    const title = line.match(TITLE);
    const current = criteria.at(-1);
    if (title) criteria.push({ title: (title[1] ?? '').replace(/\*\*|__/g, '').trim(), path: null, options: {}, steps: [], error: null });
    else if (current) readLine(current, line);
    else if (isLoose(line)) loose.push(line);
  }
  criteria.forEach(checkCriterion);
  return { criteria, problems: loose.map((line) => `"${line}" comes before the first number. Number each criterion.`) };
}

export const NO_PAGE = 'No "Given" line with the page to open.';

function checkPath(c: AppPage): void {
  if (!c.path) c.error ??= NO_PAGE;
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
  const { criteria, problems } = readCriteria(section);
  if (criteria.length > 0 && NONE_ANYWHERE.test(section)) return { criteria, problems: ['The "## Criteria" section has both a numbered list and a "None:" line. Remove one of them.'], none: null };
  const reason = section.trim().match(NONE)?.[1]?.trim();
  if (problems.length > 0) return { criteria, problems, none: null };
  if (reason === undefined) return { criteria, problems: countProblems(criteria.length, text), none: null };
  return PLACEHOLDER.test(reason) ? noCriteria('"None:" still has the example text. Write the reason, or write criteria.') : { criteria, problems: [], none: reason };
}

export const hasCriteria = (text: string): boolean => sectionsShown(text, HEADING).sections.length > 0;

export function parseCriteria(body = ''): ParsedCriteria {
  const text = body.replace(/\r\n/g, '\n');
  const { sections: [section, second], hidesRest } = sectionsShown(text, HEADING);
  if (hidesRest) return noCriteria(neverClosed('criteria'));
  if (section === undefined) return noCriteria(`No "## Criteria" section in the description. Add one, or write "${NONE_EXAMPLE}" under it when nothing a visitor sees changes.`);
  if (second !== undefined) return noCriteria('The description has more than one "## Criteria" section. Put all criteria in one.');
  return readSection(section, text);
}

const QUOTED = /"((?:[^"]|(?<=[\s(]|\w[:=](?!"[,.;]))"[^"\s][^"]*")*)"|“([^”]*)”|`([^`]*)`/g;
const NAMED = '(?:the )?(?:(?:button|link|tab|text|word|field) )?_(?: (?:button|link|tab|field|icon|key))?';

const STATES = ['disabled', 'selected', 'focused'] as const;
export type State = (typeof STATES)[number];

const STEPS = {
  'go to': { args: 1, example: 'go to "/pricing"', shape: '(?:the )?(?:page )?_(?: page)?' },
  click: { args: 1, example: 'click "Copy"', shape: `(?:on )?${NAMED}` },
  hover: { args: 1, example: 'hover "Copy"', shape: `(?:on |over )?${NAMED}` },
  type: { args: 2, example: 'type "hello" into "Search"', shape: `_ (?:into|in) ${NAMED}` },
  choose: { args: 2, example: 'choose "Large" from "Size"', shape: `_ (?:from|in) ${NAMED}` },
  drag: { args: 2, example: 'drag "Anna" to "Paid"', shape: `${NAMED} (?:to|onto|into) ${NAMED}` },
  press: { args: 1, example: 'press "Enter"', shape: NAMED },
  'scroll to': { args: 1, example: 'scroll to "Get in touch"', shape: NAMED },
  see: { args: 1, example: 'see "Copied"', shape: `${NAMED}(?: on the page| (?:is )?(?:${STATES.join('|')}))?` },
  'see picture': { args: 1, example: 'see picture "hero-dark"', shape: '(?:named )?_' },
  'not see': { args: 1, example: 'not see "Copied"', shape: `${NAMED}(?: on the page)?` },
  wait: { args: 0, example: 'wait 1s', shape: '' },
} as const;

type Verb = keyof typeof STEPS;
const isVerb = (word: string): word is Verb => word in STEPS;

function verbOf(step: string): Verb | null {
  const s = step.toLowerCase();
  const verbs = Object.keys(STEPS).filter(isVerb).toSorted((a, b) => b.length - a.length);
  return verbs.find((verb) => s.startsWith(`${verb} `) || s === verb) ?? null;
}

export type Step =
  | { verb: 'wait'; args: [number]; source: string }
  | { verb: Exclude<Verb, 'wait'>; args: string[]; row?: string; state?: State; source: string };

const IN_A_ROW: readonly Verb[] = ['click', 'hover', 'type', 'choose', 'see', 'not see'];
const ROW = ' in (?:the )?(?:(?:row|card) (?:(?:of|with|for) )?)?_(?: (?:row|card))?';

function readWait(text: string, source: string): Step | { error: string } {
  const m = text.match(/^(?:for )?(\d+(?:\.\d+)?)\s*(ms|s)$/i);
  if (!m) return { error: `"${source}": write the wait as "wait 1s" or "wait 500ms".` };
  const ms = Math.min(5000, Number(m[1]) * ((m[2] ?? '').toLowerCase() === 's' ? 1000 : 1));
  return { verb: 'wait', args: [ms], source };
}

function readQuoted(verb: Exclude<Verb, 'wait'>, said: string, source: string): Step | { error: string } {
  const { args: wanted, example, shape } = STEPS[verb];
  const args = [...said.matchAll(QUOTED)].map((m) => m[1] ?? m[2] ?? m[3] ?? '');
  if (args.length < wanted || args.slice(verb === 'type' ? 1 : 0).includes('')) {
    return { error: `"${source}": put the text in quotes, like ${example}.` };
  }
  const hasRow = args.length === wanted + 1 && IN_A_ROW.includes(verb);
  const around = said.replace(QUOTED, '_').replace(/\s+/g, ' ');
  if (!new RegExp(`^${shape}${hasRow ? ROW : ''}$`, 'i').test(around)) {
    return { error: `"${source}" says more than this step can do. Write it like ${example}, with one thing per step.` };
  }
  const state = STATES.find((one) => around.toLowerCase().split(' ').includes(one));
  return { verb, args: args.slice(0, wanted), ...(hasRow ? { row: args[wanted] ?? '' } : {}), ...(state ? { state } : {}), source };
}

export function parseStep(source: string): Step | { error: string } {
  const s = source.trim().replace(KEYWORD, '');
  const verb = verbOf(s);
  if (!verb) {
    return { error: `Unknown step "${source}". Known: ${Object.values(STEPS).map((v) => v.example).join('; ')}.` };
  }
  const said = s.slice(verb.length).trim().replace(/[.,;]$/, '');
  if (verb === 'wait') return readWait(said, source);
  return readQuoted(verb, said, source);
}
