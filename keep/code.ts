import type { Locator, Page } from 'playwright';
import { findEnd, findInState, findOffering, findText, findToDragTo, findToHover, findToPoint, findToType, findToScrollTo, keysOf, runStep, type Match } from '../action/steps/steps.ts';
import { choiceIn, EDITABLE, FOCUSED, isField, isPicker, RIGHT_AFTER, SELECT_ALL } from '../action/steps/fields.ts';
import { clickGoesThrough } from '../action/steps/clickable.ts';
import { CHOSEN, NOT_CHOSEN, TICKED } from '../action/steps/state.ts';
import type { Named } from '../action/steps/area.ts';
import { type End, pathBetween } from '../action/steps/drag.ts';
import type { State, Step } from '../format/criteria.ts';
import { type Candidate, pointsAt, type Root } from './candidate.ts';
import { rowCandidate } from './row.ts';
import { quote, written } from './quote.ts';
import { hadFrames } from '../action/browser/page.ts';
import { inAnySpelling, spellings } from '../action/steps/spellings.ts';

const ONLY_VISIBLE = '.filter({ visible: true })';

export type Typing = 'fill' | 'keys';

export interface Way {
  typing: Typing;
  drag?: 'in steps' | 'at once';
}

interface Asked extends Way {
  first: string;
  second: string;
  row: string | undefined;
  state: State | undefined;
}

type Words = Omit<Match['form'], 'whole'> & { whole?: Match['form']['whole'] };


function after({ code, locator }: Candidate, path: string): Candidate {
  const xpath = `xpath=${path}`;
  return { code: `${code}.locator(${quote(xpath)})`, locator: locator.locator(xpath) };
}

function candidate(area: Root, how: Match['how'], form: Words): Candidate {
  if (how === 'after field') return after(candidate(area, 'field', form), RIGHT_AFTER);
  if (how !== 'after label') return byName(area, how, form);
  const hasText = form.whole ?? form.name;
  return after({ code: `${area.code}.locator('label').filter({ hasText: ${written(hasText)} })`, locator: area.locator.locator('label').filter({ hasText }) }, `${RIGHT_AFTER}/descendant-or-self::*`);
}

function byName({ code, locator: area }: Root, how: Exclude<Match['how'], 'after field' | 'after label'>, { name: text, exact }: Words): Candidate {
  const name = written(text);
  const options = exact ? ', { exact: true }' : '';
  if (how === 'placeholder') return { code: `${code}.getByPlaceholder(${name}${options})`, locator: area.getByPlaceholder(text, { exact }) };
  if (how === 'label' || how === 'field') return { code: `${code}.getByLabel(${name}${options})`, locator: area.getByLabel(text, { exact }) };
  if (how === 'title') return { code: `${code}.getByTitle(${name}${options})`, locator: area.getByTitle(text, { exact }) };
  if (how === 'text') return { code: `${code}.getByText(${name}${options})`, locator: area.getByText(text, { exact }) };
  return { code: `${code}.getByRole('${how}', { name: ${name}${exact ? ', exact: true' : ''} })`, locator: area.getByRole(how, { name: text, exact }) };
}

function onlyFields(page: Page, { code, locator }: Candidate): Candidate {
  return { code: `${code}.and(page.locator(${quote(EDITABLE)}))`, locator: locator.and(page.locator(EDITABLE)) };
}

async function whichOf(visible: Locator, target: Locator, { text, inRow }: { text: string; inRow: boolean }): Promise<string> {
  if ((await visible.count()) === 1 && !inRow) return '';
  const at = await visible.evaluateAll((found, wanted) => found.findIndex((one) => one === wanted), await target.elementHandle());
  if (at === -1 && inRow) throw new Error(`Can't translate \`${text}\` in a row or card: Playwright finds something else there.`);
  return at > 0 ? `.nth(${at})` : '.first()';
}

async function shortest(page: Page, { text, row }: Named, { how, locator, form }: Match): Promise<string> {
  const area = row === undefined ? { code: 'page', locator: page } : await rowCandidate(page, row);
  const plain = [{ name: text, exact: false }, { name: text, exact: true }].map((words) => candidate(area, how, words));
  const named = candidate(area, how, form);
  const onlyField = isField(how) && how !== 'placeholder' ? onlyFields(page, named) : named;
  const all = [...plain, named, ...(onlyField === named ? [] : plain.map((one) => onlyFields(page, one))), onlyField];
  for (const { code, locator: found } of all) if (await pointsAt(found, locator)) return code;
  const best = onlyField;
  return `${best.code}${ONLY_VISIBLE}${await whichOf(best.locator.filter({ visible: true }), locator, { text, inRow: row !== undefined })}`;
}

const force = async (target: Locator): Promise<string> => ((await clickGoesThrough(target)) ? '{ force: true }' : '');

async function pointed(page: Page, { first: text, row }: Asked, act: 'click' | 'hover'): Promise<string> {
  const match = await (act === 'hover' ? findToHover : findToPoint)(page, { text, row });
  return `await ${await shortest(page, { text, row }, match)}.${act}(${await force(match.locator)});`;
}

const takesFill = (field: Locator): Promise<boolean> =>
  field.evaluate((el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable));

async function types(page: Page, { first: text, second, row, typing }: Asked): Promise<string> {
  const field = { text: second, row };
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

async function chooses(page: Page, { first: option, second, row }: Asked): Promise<string> {
  const field = { text: second, row };
  const match = await findOffering(page, option, field);
  const choice = await choiceIn(match.locator, option, second);
  return `await ${await shortest(page, field, match)}.selectOption(${'label' in choice ? `{ label: ${quote(choice.label)} }` : `{ index: ${choice.index} }`});`;
}

type Point = Record<'x' | 'y', number>;
const MOVES = 10;

async function placeIn({ name }: End, point: Point): Promise<string> {
  const { x, y, width, height } = (await name.boundingBox()) ?? { ...point, width: 0, height: 0 };
  const [across, down] = [Math.round(point.x - x), Math.round(point.y - y)];
  return Math.abs(across - width / 2) <= 1 && Math.abs(down - height / 2) <= 1 ? '' : `{ x: ${across}, y: ${down} }`;
}

async function drags(page: Page, { first, second, drag = 'in steps' }: Asked): Promise<string> {
  const from = await findEnd(page, first);
  const source = await shortest(page, { text: first }, from.match);
  const to = await findToDragTo(page, second);
  const target = await shortest(page, { text: second }, to.match);
  const path = await pathBetween(page, from, to);
  const places = path ? { sourcePosition: await placeIn(from, path.from), targetPosition: await placeIn(to, path.to) } : {};
  const options = Object.entries(places).flatMap(([name, place]) => (place === '' ? [] : [`${name}: ${place}`]));
  const all = [...options, ...(drag === 'in steps' ? [`steps: ${MOVES}`] : []), ...(options.length === 0 ? [] : ['force: true'])];
  return `await ${source}.dragTo(${target}${all.length === 0 ? '' : `, { ${all.join(', ')} }`});`;
}

async function textCandidate(page: Page, text: string): Promise<Candidate> {
  const area = { code: 'page', locator: page };
  const plain = candidate(area, 'text', { name: text, exact: false });
  const words = spellings(text);
  if (!words) return plain;
  const all = [plain, ...[words.short, words.whole].map((name) => candidate(area, 'text', { name, exact: false }))];
  for (const one of all) if ((await one.locator.filter({ visible: true }).count()) > 0) return one;
  return plain;
}

const NEAREST = (states: string[]): string => `xpath=ancestor-or-self::*[${states.join(' or ')}][1]`;
const SAYS_OFF = NEAREST(['@aria-disabled="true"']);
const SAYS_CHOSEN = NEAREST(CHOSEN.map((name) => `@${name}`));
const CAN_HAVE_FOCUS = NEAREST(['@tabindex', '@contenteditable', ...['a', 'button', 'summary', 'input', 'select', 'textarea'].map((tag) => `self::${tag}`)]);

async function around({ code, locator }: Candidate, path: string): Promise<Candidate> {
  const nearest = locator.locator(path);
  return (await pointsAt(nearest, locator)) || (await nearest.count()) === 0 ? { code, locator } : { code: `${code}.locator(${quote(path)})`, locator: nearest };
}

async function seesState(page: Page, named: Named, state: State): Promise<string> {
  const match = await findInState(page, named, state);
  if (match.isChoice) {
    const area = named.row === undefined ? { code: 'page' } : await rowCandidate(page, named.row);
    return `await expect(${area.code}.locator('select').filter({ has: page.locator('option:checked', { hasText: ${written(match.form.whole ?? match.form.name)} }) }).first()).toBeVisible();`;
  }
  const code = await shortest(page, named, match);
  const found = { code, locator: match.locator };
  if (state === 'disabled') return (await match.locator.isDisabled()) ? `await expect(${code}).toBeDisabled();` : `await expect(${(await around(found, SAYS_OFF)).code}).toHaveAttribute('aria-disabled', 'true');`;
  if (state === 'focused') return `await expect(${(await around(found, CAN_HAVE_FOCUS)).code}).toBeFocused();`;
  if (await match.locator.evaluate((el, ticked) => el.matches(ticked), TICKED)) return `await expect(${code}).toBeChecked();`;
  const holder = await around(found, SAYS_CHOSEN);
  const [name, value] = await holder.locator.evaluate((el, { names, not }): string[] => names.map((one) => [one, el.getAttribute(one) ?? '']).find(([, says]) => says !== undefined && !not.includes(says)) ?? [], { names: CHOSEN, not: NOT_CHOSEN });
  if (name === undefined || value === undefined) throw new Error(`Can't translate \`see "${named.text}" ${state}\`: Playwright has no short way to find what says so.`);
  return `await expect(${holder.code}).toHaveAttribute(${quote(name)}, ${quote(value)});`;
}

async function seesText(page: Page, { first: text, row, state }: Asked): Promise<string> {
  if (state) return seesState(page, { text, row }, state);
  const { locator: found, framed, where } = await findText(page, { text, row });
  if (framed) throw new Error(`Can't translate \`see "${text}"\`: it is inside a frame, and \`to-playwright\` doesn't write tests for those.`);
  if (where === 'stylesheet') throw new Error(`Can't translate \`see "${text}"\`: a stylesheet adds that text, and Playwright can't look for it.`);
  if (where === 'text area') throw new Error(`Can't translate \`see "${text}"\`: that text was typed in a text area, and Playwright only looks for the text it started with.`);
  if (row !== undefined) return `await expect(${(await rowCandidate(page, row)).code}.getByText(${written(inAnySpelling(text))})${ONLY_VISIBLE}.first()).toBeVisible();`;
  const { code, locator } = await textCandidate(page, text);
  if (await pointsAt(locator, found)) return `await expect(${code}).toBeVisible();`;
  return `await expect(${code}${ONLY_VISIBLE}.first()).toBeVisible();`;
}

const SETTLED = "await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => undefined);\nawait page.waitForTimeout(1000);";

async function seesNoText(page: Page, { first: text, row }: Asked): Promise<string> {
  const words = inAnySpelling(text);
  if (row !== undefined) {
    const { code, locator } = await rowCandidate(page, row);
    if (hadFrames(page)) throw new Error(`Can't translate \`not see "${text}" in "${row}"\`: the page had a frame, and that test wouldn't look in it.`);
    const notTyped = (await locator.getByText(words).and(page.locator('textarea')).count()) > 0 ? `.and(page.locator(':not(textarea)'))` : '';
    return `${SETTLED}\nawait expect(${code}).toBeVisible();\nawait expect(${code}.getByText(${written(words)})${notTyped}${ONLY_VISIBLE}).toHaveCount(0);`;
  }
  const old = await Promise.all(page.frames().map((frame) => frame.getByText(words).and(frame.locator('textarea')).count().catch(() => 0)));
  const from = (root: 'page' | 'frame'): string => `${root}.getByText(${written(words)})${old.some(Boolean) ? `.and(${root}.locator(':not(textarea)'))` : ''}`;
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
  click: (page, asked) => pointed(page, asked, 'click'),
  hover: (page, asked) => pointed(page, asked, 'hover'),
  type: types,
  choose: chooses,
  drag: drags,
  press: (_page, { first: key }) => `await page.keyboard.press(${quote(keysOf(key))});`,
  'scroll to': async (page, { first: text }) => `await ${await shortest(page, { text }, await findToScrollTo(page, text))}.scrollIntoViewIfNeeded();`,
  wait: (_page, { first: ms }) => `await page.waitForTimeout(${ms});`,
};

const AFTER: Partial<Record<Step['verb'], Write>> = { see: seesText, 'see picture': seesPicture, 'not see': seesNoText };

export async function translate(page: Page, step: Step, { origin, ...way }: Way & { origin: string }): Promise<string[]> {
  const [first = '', second = ''] = step.args.map(String);
  const { row, state } = step.verb === 'wait' ? {} : step;
  const asked = { first, second, row, state, ...way };
  const before = await BEFORE[step.verb]?.(page, asked);
  await runStep(page, step, origin);
  const played = before !== undefined && step.verb === 'type' ? await asReached(page, before, first) : before;
  const code = played ?? (await AFTER[step.verb]?.(page, asked));
  if (code === undefined) throw new Error(`Can't translate "${step.source}".`);
  return code.split('\n');
}
