import type { Locator, Page } from 'playwright';
import { fieldWays, findOffering, findText, findWay, runStep, type Way } from '../action/steps.ts';
import { EDITABLE, FOCUSED, kindOf } from '../action/fields.ts';
import type { Step } from '../format/criteria.ts';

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

function candidate(page: Page, how: Way['how'], text: string, exact: boolean): Candidate {
  const name = quote(text);
  const options = exact ? ', { exact: true }' : '';
  if (how === 'placeholder') return { code: `page.getByPlaceholder(${name}${options})`, locator: page.getByPlaceholder(text, { exact }) };
  if (how === 'label') return { code: `page.getByLabel(${name}${options})`, locator: page.getByLabel(text, { exact }) };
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

async function shortest(page: Page, text: string, { how, locator }: Way, field = false): Promise<string> {
  const [loose, exact] = [candidate(page, how, text, false), candidate(page, how, text, true)];
  const narrowed: Candidate[] = how === 'label' && field ? [onlyFields(page, loose), onlyFields(page, exact)] : [];
  for (const { code, locator: found } of [loose, exact, ...narrowed]) if (await pointsAt(found, locator)) return code;
  const [bestLoose, bestExact] = narrowed.length > 0 ? ([onlyFields(page, loose), onlyFields(page, exact)] as const) : ([loose, exact] as const);
  const best = (await bestExact.locator.filter({ visible: true }).count()) > 0 ? bestExact : bestLoose;
  const visible = best.locator.filter({ visible: true });
  return `${best.code}${ONLY_VISIBLE}${(await visible.count()) === 1 ? '' : '.first()'}`;
}

const target = async (page: Page, text: string): Promise<string> => shortest(page, text, await findWay(page, text));

const takesFill = (field: Locator): Promise<boolean> =>
  field.evaluate((el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable));

const isField = (locator: Locator): Promise<boolean> => locator.evaluate((el, selector) => el.matches(selector), EDITABLE);

async function types(page: Page, { first: text, second: field, typing }: Asked): Promise<Written> {
  const way = await findWay(page, field, fieldWays);
  const code = await shortest(page, field, way, await isField(way.locator));
  const { kind } = await kindOf(way.locator);
  if (kind === 'picker' || (typing === 'fill' && (await takesFill(way.locator)))) return `await ${code}.fill(${quote(text)});`;
  const typed = `\nawait page.keyboard.type(${quote(text)});`;
  if (kind === 'filled') return `await ${code}.click();\nawait ${code}.fill('');${typed}`;
  return (emptiedFocused) => `await ${code}.click();${emptiedFocused ? `\nawait page.locator(${quote(FOCUSED)}).fill('');` : ''}${typed}`;
}

async function chooses(page: Page, { first: option, second: field }: Asked): Promise<string> {
  const way = await findOffering(page, option, field);
  return `await ${await shortest(page, field, way, await isField(way.locator))}.selectOption({ label: ${quote(option)} });`;
}

async function seesText(page: Page, { first: text }: Asked): Promise<string> {
  const { code, locator } = candidate(page, 'text', text, false);
  const { locator: found } = await findText(page, text);
  if (await pointsAt(locator, found)) return `await expect(${code}).toBeVisible();`;
  return `await expect(${code}${ONLY_VISIBLE}.first()).toBeVisible();`;
}

const SETTLED = "await page.waitForLoadState('networkidle');\nawait page.waitForTimeout(1000);";

async function seesNoText(page: Page, { first: text }: Asked): Promise<string> {
  const { code, locator } = candidate(page, 'text', text, false);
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

type Written = string | ((emptiedFocused: boolean) => string);
type Write = (page: Page, asked: Asked) => Promise<Written> | Written;

const BEFORE: Partial<Record<Step['verb'], Write>> = {
  'go to': (_page, { first: path }) => `await page.goto(${quote(path)});`,
  click: async (page, { first: text }) => `await ${await target(page, text)}.click();`,
  hover: async (page, { first: text }) => `await ${await target(page, text)}.hover();`,
  type: types,
  choose: chooses,
  press: (_page, { first: key }) => `await page.keyboard.press(${quote(key)});`,
  'scroll to': async (page, { first: text }) => `await ${await target(page, text)}.scrollIntoViewIfNeeded();`,
  wait: (_page, { first: ms }) => `await page.waitForTimeout(${ms});`,
};

const AFTER: Partial<Record<Step['verb'], Write>> = { see: seesText, 'see picture': seesPicture, 'not see': seesNoText };

export async function translate(page: Page, step: Step, { origin, typing }: { origin: string; typing: Typing }): Promise<string[]> {
  const [first = '', second = ''] = step.args.map(String);
  const asked = { first, second, typing };
  const before = await BEFORE[step.verb]?.(page, asked);
  const emptiedFocused = await runStep(page, step, origin);
  const written = before ?? (await AFTER[step.verb]?.(page, asked));
  const code = typeof written === 'function' ? written(emptiedFocused) : written;
  if (code === undefined) throw new Error(`Can't translate "${step.source}".`);
  return code.split('\n');
}
