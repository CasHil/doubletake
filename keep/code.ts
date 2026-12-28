import type { Locator, Page } from 'playwright';
import { findOffering, findText, findToHover, findToPoint, findToType, findToScrollTo, keysOf, runStep, type Match } from '../action/steps/steps.ts';
import { choiceIn, EDITABLE, FOCUSED, isField, isPicker, RIGHT_AFTER, SELECT_ALL } from '../action/steps/fields.ts';
import { clickGoesThrough } from '../action/steps/clickable.ts';
import type { Step } from '../format/criteria.ts';
import { hadFrames } from '../action/browser/page.ts';
import { inAnySpelling, spellings } from '../action/steps/spellings.ts';

const QUOTED = { "'": "\\'", '\\"': '"' } as const;
const isQuoted = (found: string): found is keyof typeof QUOTED => found in QUOTED;

export const quote = (text: string): string =>
  `'${JSON.stringify(text).slice(1, -1).replace(/\\\\|\\"|'/g, (found) => (isQuoted(found) ? QUOTED[found] : found))}'`;

const ONLY_VISIBLE = '.filter({ visible: true })';

export type Typing = 'fill' | 'keys';

interface Asked {
  first: string;
  second: string;
  typing: Typing;
}

interface Candidate {
  code: string;
  locator: Locator;
}

type Words = Omit<Match['form'], 'whole'> & { whole?: Match['form']['whole'] };

const written = (name: string | RegExp): string => (typeof name === 'string' ? quote(name) : name.toString());

function after({ code, locator }: Candidate, path: string): Candidate {
  const xpath = `xpath=${path}`;
  return { code: `${code}.locator(${quote(xpath)})`, locator: locator.locator(xpath) };
}

function candidate(page: Page, how: Match['how'], form: Words): Candidate {
  if (how === 'after field') return after(candidate(page, 'field', form), RIGHT_AFTER);
  if (how !== 'after label') return byName(page, how, form);
  const hasText = form.whole ?? form.name;
  return after({ code: `page.locator('label').filter({ hasText: ${written(hasText)} })`, locator: page.locator('label').filter({ hasText }) }, `${RIGHT_AFTER}/descendant-or-self::*`);
}

function byName(page: Page, how: Exclude<Match['how'], 'after field' | 'after label'>, { name: text, exact }: Words): Candidate {
  const name = written(text);
  const options = exact ? ', { exact: true }' : '';
  if (how === 'placeholder') return { code: `page.getByPlaceholder(${name}${options})`, locator: page.getByPlaceholder(text, { exact }) };
  if (how === 'label' || how === 'field') return { code: `page.getByLabel(${name}${options})`, locator: page.getByLabel(text, { exact }) };
  if (how === 'title') return { code: `page.getByTitle(${name}${options})`, locator: page.getByTitle(text, { exact }) };
  if (how === 'text') return { code: `page.getByText(${name}${options})`, locator: page.getByText(text, { exact }) };
  return { code: `page.getByRole('${how}', { name: ${name}${exact ? ', exact: true' : ''} })`, locator: page.getByRole(how, { name: text, exact }) };
}

async function pointsAt(locator: Locator, target: Locator): Promise<boolean> {
  if ((await locator.count()) !== 1) return false;
  const element = await target.elementHandle();
  return element !== null && (await locator.evaluate((found, wanted) => found === wanted, element));
}

function onlyFields(page: Page, { code, locator }: Candidate): Candidate {
  return { code: `${code}.and(page.locator(${quote(EDITABLE)}))`, locator: locator.and(page.locator(EDITABLE)) };
}

async function whichOf(visible: Locator, target: Locator): Promise<string> {
  if ((await visible.count()) === 1) return '';
  const at = await visible.evaluateAll((found, wanted) => found.findIndex((one) => one === wanted), await target.elementHandle());
  return at > 0 ? `.nth(${at})` : '.first()';
}

async function shortest(page: Page, text: string, { how, locator, form }: Match): Promise<string> {
  const plain = [{ name: text, exact: false }, { name: text, exact: true }].map((words) => candidate(page, how, words));
  const named = candidate(page, how, form);
  const onlyField = isField(how) && how !== 'placeholder' ? onlyFields(page, named) : named;
  const all = [...plain, named, ...(onlyField === named ? [] : plain.map((one) => onlyFields(page, one))), onlyField];
  for (const { code, locator: found } of all) if (await pointsAt(found, locator)) return code;
  const best = onlyField;
  return `${best.code}${ONLY_VISIBLE}${await whichOf(best.locator.filter({ visible: true }), locator)}`;
}

const force = async (target: Locator): Promise<string> => ((await clickGoesThrough(target)) ? '{ force: true }' : '');

async function pointed(page: Page, text: string, act: 'click' | 'hover'): Promise<string> {
  const match = await (act === 'hover' ? findToHover : findToPoint)(page, text);
  return `await ${await shortest(page, text, match)}.${act}(${await force(match.locator)});`;
}

const takesFill = (field: Locator): Promise<boolean> =>
  field.evaluate((el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable));

async function types(page: Page, { first: text, second: field, typing }: Asked): Promise<string> {
  const match = await findToType(page, field);
  const code = await shortest(page, field, match);
  if ((await isPicker(match.locator)) || (typing === 'fill' && (await takesFill(match.locator)))) return `await ${code}.fill(${quote(text)});`;
  const entry = text === '' ? `await page.keyboard.press('Delete');` : `await page.keyboard.type(${quote(text)});`;
  const leadsThere = isField(match.how) ? '' : `\nawait page.locator(':focus').and(page.locator(${quote(EDITABLE)})).waitFor();`;
  return `await ${code}.click(${await force(match.locator)});${leadsThere}\nawait page.keyboard.press(${quote(SELECT_ALL)});\n${entry}`;
}

async function asReached(page: Page, code: string, text: string): Promise<string> {
  const [click = ''] = code.split('\n');
  const reached = page.locator(FOCUSED);
  const picked = /\.click\(.*\);$/.test(click) && (await reached.count()) === 1 && (await isPicker(reached));
  return picked ? `${click}\nawait page.locator(${quote(FOCUSED)}).fill(${quote(text)});` : code;
}

async function chooses(page: Page, { first: option, second: field }: Asked): Promise<string> {
  const match = await findOffering(page, option, field);
  const choice = await choiceIn(match.locator, option, field);
  return `await ${await shortest(page, field, match)}.selectOption(${'label' in choice ? `{ label: ${quote(choice.label)} }` : `{ index: ${choice.index} }`});`;
}

async function textCandidate(page: Page, text: string): Promise<Candidate> {
  const plain = candidate(page, 'text', { name: text, exact: false });
  const words = spellings(text);
  if (!words) return plain;
  const all = [plain, ...[words.short, words.whole].map((name) => candidate(page, 'text', { name, exact: false }))];
  for (const one of all) if ((await one.locator.filter({ visible: true }).count()) > 0) return one;
  return plain;
}

async function seesText(page: Page, { first: text }: Asked): Promise<string> {
  const { code, locator } = await textCandidate(page, text);
  const { locator: found, framed, where } = await findText(page, text);
  if (framed) throw new Error(`Can't translate \`see "${text}"\`: it is inside a frame, and \`to-playwright\` doesn't write tests for those.`);
  if (where === 'stylesheet') throw new Error(`Can't translate \`see "${text}"\`: a stylesheet adds that text, and Playwright can't look for it.`);
  if (where === 'text area') throw new Error(`Can't translate \`see "${text}"\`: that text was typed in a text area, and Playwright only looks for the text it started with.`);
  if (await pointsAt(locator, found)) return `await expect(${code}).toBeVisible();`;
  return `await expect(${code}${ONLY_VISIBLE}.first()).toBeVisible();`;
}

const SETTLED = "await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => undefined);\nawait page.waitForTimeout(1000);";

async function seesNoText(page: Page, { first: text }: Asked): Promise<string> {
  const words = inAnySpelling(text);
  const old = await Promise.all(page.frames().map((frame) => frame.getByText(words).and(frame.locator('textarea')).count().catch(() => 0)));
  const from = (root: 'page' | 'frame'): string => `${root}.getByText(${typeof words === 'string' ? quote(words) : words.toString()})${old.some(Boolean) ? `.and(${root}.locator(':not(textarea)'))` : ''}`;
  if (hadFrames(page)) return `${SETTLED}\nfor (const frame of page.frames().filter((one) => one.url())) await expect(${from('frame')}${ONLY_VISIBLE}).toHaveCount(0);`;
  const locator = page.getByText(words);
  const code = from('page');
  return `${SETTLED}\n${(await locator.count()) > 1 ? `await expect(${code}${ONLY_VISIBLE}).toHaveCount(0);` : `await expect(${code}).toBeHidden();`}`;
}

async function seesPicture(page: Page, { first: name }: Asked): Promise<string> {
  const selector = `img[src*=${JSON.stringify(name)}]`;
  const pictures = page.locator(selector).filter({ visible: true });
  const count = await pictures.count();
  if (count === 0) throw new Error(`Can't translate \`see picture "${name}"\`: Playwright can only look for an <img> with that in its src, and this picture isn't one.`);
  const all = await page.locator(selector).count();
  return `await expect(page.locator(${quote(selector)})${all === 1 ? '' : `${ONLY_VISIBLE}.first()`}).toBeVisible();`;
}

type Write = (page: Page, asked: Asked) => Promise<string> | string;

const BEFORE: Partial<Record<Step['verb'], Write>> = {
  'go to': (_page, { first: path }) => `await page.goto(${quote(path)});`,
  click: (page, { first: text }) => pointed(page, text, 'click'),
  hover: (page, { first: text }) => pointed(page, text, 'hover'),
  type: types,
  choose: chooses,
  press: (_page, { first: key }) => `await page.keyboard.press(${quote(keysOf(key))});`,
  'scroll to': async (page, { first: text }) => `await ${await shortest(page, text, await findToScrollTo(page, text))}.scrollIntoViewIfNeeded();`,
  wait: (_page, { first: ms }) => `await page.waitForTimeout(${ms});`,
};

const AFTER: Partial<Record<Step['verb'], Write>> = { see: seesText, 'see picture': seesPicture, 'not see': seesNoText };

export async function translate(page: Page, step: Step, { origin, typing }: { origin: string; typing: Typing }): Promise<string[]> {
  const [first = '', second = ''] = step.args.map(String);
  const asked = { first, second, typing };
  const before = await BEFORE[step.verb]?.(page, asked);
  await runStep(page, step, origin);
  const played = before !== undefined && step.verb === 'type' ? await asReached(page, before, first) : before;
  const code = played ?? (await AFTER[step.verb]?.(page, asked));
  if (code === undefined) throw new Error(`Can't translate "${step.source}".`);
  return code.split('\n');
}
