import type { Locator, Page } from 'playwright';
import { findText, findWay, runStep, type Way } from '../action/steps.ts';
import type { Step } from '../format/criteria.ts';

const QUOTED = { "'": "\\'", '\\"': '"' } as const;
const isQuoted = (found: string): found is keyof typeof QUOTED => found in QUOTED;

export const quote = (text: string): string =>
  `'${JSON.stringify(text).slice(1, -1).replace(/\\\\|\\"|'/g, (found) => (isQuoted(found) ? QUOTED[found] : found))}'`;

const ONLY_VISIBLE = '.filter({ visible: true })';

interface Candidate {
  code: string;
  locator: Locator;
}

function candidate(page: Page, how: Way['how'], text: string, exact: boolean): Candidate {
  const name = quote(text);
  const options = exact ? ', { exact: true }' : '';
  if (how === 'label') return { code: `page.getByLabel(${name}${options})`, locator: page.getByLabel(text, { exact }) };
  if (how === 'text') return { code: `page.getByText(${name}${options})`, locator: page.getByText(text, { exact }) };
  return { code: `page.getByRole('${how}', { name: ${name}${exact ? ', exact: true' : ''} })`, locator: page.getByRole(how, { name: text, exact }) };
}

async function pointsAt(locator: Locator, target: Locator): Promise<boolean> {
  if ((await locator.count()) !== 1) return false;
  const element = await target.elementHandle();
  return element !== null && (await locator.evaluate((found, wanted) => found === wanted, element));
}

async function shortest(page: Page, text: string, { how, locator }: Way): Promise<string> {
  const [loose, exact] = [candidate(page, how, text, false), candidate(page, how, text, true)];
  for (const { code, locator: found } of [loose, exact]) if (await pointsAt(found, locator)) return code;
  const best = (await exact.locator.filter({ visible: true }).count()) > 0 ? exact : loose;
  const visible = best.locator.filter({ visible: true });
  return `${best.code}${ONLY_VISIBLE}${(await visible.count()) === 1 ? '' : '.first()'}`;
}

const target = async (page: Page, text: string): Promise<string> => shortest(page, text, await findWay(page, text));

async function seesText(page: Page, text: string): Promise<string> {
  const { code, locator } = candidate(page, 'text', text, false);
  const { locator: found } = await findText(page, text);
  if (await pointsAt(locator, found)) return `await expect(${code}).toBeVisible();`;
  return `await expect(${code}${ONLY_VISIBLE}.first()).toBeVisible();`;
}

async function seesNoText(page: Page, text: string): Promise<string> {
  const { code, locator } = candidate(page, 'text', text, false);
  return (await locator.count()) > 1 ? `await expect(${code}${ONLY_VISIBLE}).toHaveCount(0);` : `await expect(${code}).toBeHidden();`;
}

async function seesPicture(page: Page, name: string): Promise<string> {
  const selector = `img[src*=${JSON.stringify(name)}]`;
  const pictures = page.locator(selector).filter({ visible: true });
  const count = await pictures.count();
  if (count === 0) throw new Error(`Can't translate \`see picture "${name}"\`: Playwright can only look for an <img> with that in its src, and this picture isn't one.`);
  const all = await page.locator(selector).count();
  return `await expect(page.locator(${quote(selector)})${all === 1 ? '' : `${ONLY_VISIBLE}.first()`}).toBeVisible();`;
}

type Write = (page: Page, first: string, second: string) => Promise<string> | string;

const BEFORE: Partial<Record<Step['verb'], Write>> = {
  'go to': (_page, path) => `await page.goto(${quote(path)});`,
  click: async (page, text) => `await ${await target(page, text)}.click();`,
  hover: async (page, text) => `await ${await target(page, text)}.hover();`,
  type: async (page, text, field) => `await ${await target(page, field)}.fill(${quote(text)});`,
  press: (_page, key) => `await page.keyboard.press(${quote(key)});`,
  'scroll to': async (page, text) => `await ${await target(page, text)}.scrollIntoViewIfNeeded();`,
  wait: (_page, ms) => `await page.waitForTimeout(${ms});`,
};

const AFTER: Partial<Record<Step['verb'], Write>> = { see: seesText, 'see picture': seesPicture, 'not see': seesNoText };

export async function translate(page: Page, step: Step, origin: string): Promise<string> {
  const [first = '', second = ''] = step.args.map(String);
  const before = await BEFORE[step.verb]?.(page, first, second);
  await runStep(page, step, origin);
  const code = before ?? (await AFTER[step.verb]?.(page, first, second));
  if (code === undefined) throw new Error(`Can't translate "${step.source}".`);
  return code;
}
