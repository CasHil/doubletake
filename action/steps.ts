import type { Frame, Locator, Page } from 'playwright';
import type { Step } from '../format/criteria.ts';
import { alike } from './alike.ts';
import { chooseFrom, fieldShows, fieldsNamed, offers, typeInto } from './fields.ts';
import type { Spot } from './focus.ts';
import { ringAround } from './overlay.ts';
import { onceLoaded, open, PATIENCE, quiet, TIMEOUT, until } from './page.ts';
import { moveTo } from './pointer.ts';
import { saidWays, type Said } from './said.ts';
import { firstInSight, SIGHT } from './sight.ts';
import { standStill, surroundingsOf } from './surroundings.ts';

const SCROLL_PAUSE = 600;
const SETTLE_PAUSE = 300;
const STAYS_AWAY = 1000;
const PICTURE_MARK = 'data-doubletake-picture';

type Seen = (spot: Spot) => void;

export interface Way {
  locator: Locator;
  how: 'button' | 'link' | 'label' | 'field' | 'placeholder' | 'text';
  said: Said;
}

type Ways = (page: Page, said: Said) => Omit<Way, 'said'>[];

const waysToSay: Ways = (page, { name, exact }) => [
  { how: 'button', locator: page.getByRole('button', { name, exact }) },
  { how: 'link', locator: page.getByRole('link', { name, exact }) },
  { how: 'label', locator: page.getByLabel(name, { exact }) },
  { how: 'text', locator: page.getByText(name, { exact }) },
];

async function firstVisible(ways: Way[]): Promise<Way | null> {
  for (const { locator, ...way } of ways) {
    const visible = locator.filter({ visible: true });
    if ((await visible.count()) > 0) return { ...way, locator: visible.first() };
  }
  return null;
}

interface Text {
  locator: Locator;
  added: boolean;
}

async function textIn(page: Page | Frame, text: string): Promise<Text | null> {
  const written = page.getByText(alike(text)).filter({ visible: true });
  for (const [added, locator] of [[false, written], [true, page.locator('body *')]] as const) {
    const at = await locator.evaluateAll(firstInSight, { ...SIGHT, text, added });
    if (at !== -1) return { locator: locator.nth(at), added };
  }
  return null;
}

async function isShown(frame: Frame): Promise<boolean> {
  const parent = frame.parentFrame();
  return !parent || ((await (await frame.frameElement()).isVisible()) && isShown(parent));
}

async function visibleText(page: Page, text: string): Promise<Text & { framed: boolean } | null> {
  for (const frame of page.frames()) {
    const framed = frame !== page.mainFrame();
    const look = async (): Promise<Text | null> => ((await isShown(frame)) ? textIn(frame, text) : null);
    const found = framed ? await look().catch(() => null) : await textIn(page, text);
    if (found) return { ...found, framed };
  }
  return null;
}

export const fieldWays: Ways[] = [(page, said) => [...fieldsNamed(page, said), ...waysToSay(page, said)]];

const dropDownWays: Ways[] = [fieldsNamed, waysToSay];

const visibleWay = (page: Page, text: string, inOrder: Ways[]): Promise<Way | null> =>
  firstVisible(inOrder.flatMap((ways) => saidWays(text).flatMap((said) => ways(page, said).map((way) => ({ ...way, said })))));

export async function findWay(page: Page, text: string, ways: Ways[] = [waysToSay]): Promise<Way> {
  const found = await onceLoaded(page, () => visibleWay(page, text, ways));
  if (!found) throw new Error(`Nothing on the page says "${text}".`);
  return found;
}

export async function findOffering(page: Page, option: string, field: string): Promise<Way> {
  const offering = await onceLoaded(page, async () => {
    const way = await visibleWay(page, field, dropDownWays);
    return way && (await offers(way.locator, option)) ? visibleWay(page, field, dropDownWays) : null;
  });
  return offering ?? findWay(page, field, dropDownWays);
}

const find = async (page: Page, text: string): Promise<Locator> => (await findWay(page, text)).locator;

export async function findText(page: Page, text: string): Promise<Text & { framed: boolean }> {
  const found = await onceLoaded(page, () => visibleText(page, text));
  if (!found) throw new Error(`Expected to see "${text}", but it isn't on the page.`);
  return found;
}

async function glide(locator: Locator): Promise<void> {
  await locator.evaluate((el) => (getComputedStyle(el).display === 'contents' ? el.parentElement ?? el : el).scrollIntoView({ behavior: 'smooth', block: 'center' }), undefined, { timeout: TIMEOUT });
  await locator.page().waitForTimeout(SCROLL_PAUSE);
  await standStill(locator, TIMEOUT);
}

async function boxOf(locator: Locator, whole: boolean): Promise<Spot | null> {
  const box = await locator.boundingBox({ timeout: TIMEOUT });
  if (whole) return box;
  const text = await locator.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x, y, width, height };
  }, undefined, { timeout: TIMEOUT });
  return text.width > 0 && (!box || text.width < box.width) ? text : box;
}

async function notice(locator: Locator, box: Spot, seen: Seen): Promise<void> {
  for (const near of await surroundingsOf(locator, TIMEOUT)) seen(near);
  seen(box);
}

async function point(page: Page, { locator: target }: Way, seen: Seen): Promise<Locator> {
  await glide(target);
  const box = await target.boundingBox({ timeout: TIMEOUT });
  if (box) await notice(target, box, seen);
  if (box) await moveTo(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  return target;
}

async function show(locator: Locator, seen: Seen, whole = false): Promise<void> {
  await glide(locator);
  const box = await boxOf(locator, whole);
  if (box) await notice(locator, box, seen);
  if (box) await locator.evaluate(ringAround, box, { timeout: TIMEOUT });
}

async function showFramed(locator: Locator, seen: Seen): Promise<void> {
  await glide(locator);
  const box = await locator.boundingBox({ timeout: TIMEOUT });
  if (box) seen(box);
}

type Found = 'loaded' | 'broken';

async function markPicture([name, mark]: readonly [string, string]): Promise<Found | null> {
  for (const old of document.querySelectorAll(`[${mark}]`)) old.removeAttribute(mark);
  const picture = [...document.querySelectorAll('body, body *')].find((el) => {
    const source = el instanceof HTMLImageElement ? el.currentSrc || el.src : '';
    return el.checkVisibility({ visibilityProperty: true }) && `${getComputedStyle(el).backgroundImage} ${source}`.includes(name);
  });
  picture?.setAttribute(mark, '');
  if (!(picture instanceof HTMLImageElement)) return picture ? 'loaded' : null;
  if (!picture.complete) picture.scrollIntoView({ block: 'center' });
  else if (await picture.decode().then(() => true, () => false)) return 'loaded';
  return 'broken';
}

async function see(page: Page, text: string, seen: Seen): Promise<void> {
  const { locator, framed, added } = await findText(page, text);
  await (framed ? showFramed(locator, seen) : show(locator, seen, added));
}

async function seePicture(page: Page, name: string, seen: Seen): Promise<void> {
  let found: Found | null = null;
  await onceLoaded(page, async () => {
    found = await page.evaluate(markPicture, [name, PICTURE_MARK] as const);
    return found === 'loaded' ? found : null;
  });
  if (found === 'broken') throw new Error(`Expected to see a picture named "${name}", but it didn't load.`);
  if (!found) throw new Error(`Expected to see a picture named "${name}", but no visible picture has it in its file name.`);
  await show(page.locator(`[${PICTURE_MARK}]`).first(), seen);
}

async function notSee(page: Page, text: string): Promise<void> {
  await page.waitForTimeout(SETTLE_PAUSE);
  await quiet(page, PATIENCE);
  const isGone = async (): Promise<true | null> => ((await visibleText(page, text)) || (await fieldShows(page, text)) ? null : true);
  const gone = await until(isGone);
  const back = gone && await until(async () => ((await isGone()) ? null : true), STAYS_AWAY);
  if (!gone || back) throw new Error(`Expected not to see "${text}", but it is on the page.`);
}

interface Inputs {
  first: string;
  second: string;
  origin: string;
  seen: Seen;
}

async function type(page: Page, { first: text, second: field, seen }: Inputs): Promise<void> {
  await typeInto(await point(page, await findWay(page, field, fieldWays), seen), text, field);
}

async function choose(page: Page, { first: option, second: field, seen }: Inputs): Promise<void> {
  await chooseFrom(await point(page, await findOffering(page, option, field), seen), option, field);
}

type Action = (page: Page, args: Inputs) => Promise<void>;

const ACTIONS: Record<Exclude<Step['verb'], 'wait'>, Action> = {
  'go to': async (page, { first, origin }) => { await open(page, origin, first); },
  click: async (page, { first, seen }) => (await point(page, await findWay(page, first), seen)).click({ timeout: TIMEOUT }),
  hover: async (page, { first, seen }) => (await point(page, await findWay(page, first), seen)).hover({ timeout: TIMEOUT }),
  type,
  choose,
  press: (page, { first }) => page.keyboard.press(first),
  'scroll to': async (page, { first }) => glide(await find(page, first)),
  see: (page, { first, seen }) => see(page, first, seen),
  'see picture': (page, { first, seen }) => seePicture(page, first, seen),
  'not see': (page, { first }) => notSee(page, first),
};

export async function runStep(page: Page, step: Step, origin: string, seen: Seen = () => undefined): Promise<void> {
  if (step.verb === 'wait') {
    await page.waitForTimeout(step.args[0]);
    return;
  }
  const [first = '', second = ''] = step.args;
  await ACTIONS[step.verb](page, { first, second, origin, seen });
}
