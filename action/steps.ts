import type { Frame, Locator, Page } from 'playwright';
import type { Step } from '../format/criteria.ts';
import { alike } from './alike.ts';
import { CouldNotRun } from './errors.ts';
import { chooseFrom, type Field, fieldsNamed, offers, typeInto } from './fields.ts';
import type { Spot } from './focus.ts';
import { ringAround } from './overlay.ts';
import { movedOn, open, quiet, TIMEOUT, until } from './page.ts';
import { moveTo } from './pointer.ts';
import { whileScrolledTo } from './reveal.ts';
import { firstInSight, SIGHT } from './sight.ts';
import { standStill, surroundingsOf } from './surroundings.ts';

const SCROLL_PAUSE = 600;
const SETTLE_PAUSE = 300;
const STAYS_AWAY = 1000;
const PICTURE_MARK = 'data-doubletake-picture';

type Seen = (spot: Spot) => void;

export interface Way {
  locator: Locator;
  how: 'button' | 'link' | 'label' | 'text' | Field['how'];
}

const waysToSay = (page: Page, text: string, exact: boolean): Way[] => [
  { how: 'button', locator: page.getByRole('button', { name: text, exact }) },
  { how: 'link', locator: page.getByRole('link', { name: text, exact }) },
  { how: 'label', locator: page.getByLabel(text, { exact }) },
  { how: 'text', locator: page.getByText(text, { exact }) },
];

async function firstVisible(ways: Way[]): Promise<Way | null> {
  for (const { how, locator } of ways) {
    const visible = locator.filter({ visible: true });
    if ((await visible.count()) > 0) return { how, locator: visible.first() };
  }
  return null;
}

async function textIn(page: Page | Frame, text: string): Promise<Way | null> {
  const named = page.getByText(alike(text));
  const at = await named.evaluateAll(firstInSight, { ...SIGHT, text });
  return at === -1 ? null : { how: 'text', locator: named.nth(at) };
}

async function isShown(frame: Frame): Promise<boolean> {
  const parent = frame.parentFrame();
  return !parent || ((await (await frame.frameElement()).evaluate(firstInSight, { ...SIGHT, text: '' })) === 0 && isShown(parent));
}

const loadedFrames = (page: Page): Frame[] => page.frames().filter((frame) => frame === page.mainFrame() || frame.url() !== '');

async function visibleText(page: Page, text: string): Promise<Way & { framed: boolean } | null> {
  for (const frame of loadedFrames(page)) {
    const framed = frame !== page.mainFrame();
    const look = async (): Promise<Way | null> => ((await isShown(frame)) ? textIn(frame, text) : null);
    const found = framed ? await look().catch(() => null) : await textIn(page, text);
    if (found) return { ...found, framed };
  }
  return null;
}

type Ways = (page: Page, text: string, exact: boolean) => Way[];

export const fieldWays: Ways = (page, text, exact) => [...fieldsNamed(page, text, exact), ...waysToSay(page, text, exact)];

const dropDownWays: Ways = (page, text, exact) => [...fieldsNamed(page, text, exact), ...(exact ? [] : [...waysToSay(page, text, true), ...waysToSay(page, text, false)])];

const visibleWay = (page: Page, text: string, ways: Ways): Promise<Way | null> => firstVisible([...ways(page, text, true), ...ways(page, text, false)]);

export async function findWay(page: Page, text: string, ways: Ways = waysToSay): Promise<Way> {
  const found = await until(() => visibleWay(page, text, ways));
  if (!found) throw new Error(`Nothing on the page says "${text}".`);
  return found;
}

export async function findOffering(page: Page, option: string, field: string): Promise<Way> {
  const offering = await until(async () => {
    const way = await visibleWay(page, field, dropDownWays);
    return way && (await offers(way.locator, option)) ? visibleWay(page, field, dropDownWays) : null;
  });
  return offering ?? findWay(page, field, dropDownWays);
}

const find = async (page: Page, text: string): Promise<Locator> => (await findWay(page, text)).locator;

async function scrolledTo(page: Page, text: string): ReturnType<typeof visibleText> {
  for (const frame of loadedFrames(page)) {
    const found = await whileScrolledTo(frame.getByText(alike(text)), () => visibleText(page, text)).catch((error: unknown) => {
      if (frame === page.mainFrame() || movedOn(error)) throw error;
      return null;
    });
    if (found) return found;
  }
  return null;
}

const textAnywhere = async (page: Page, text: string): ReturnType<typeof visibleText> => (await visibleText(page, text)) ?? scrolledTo(page, text);

export async function findText(page: Page, text: string): Promise<Way & { framed: boolean }> {
  const found = await until(() => textAnywhere(page, text).catch((error: unknown) => {
    if (movedOn(error)) return null;
    throw error;
  }));
  if (!found) throw new Error(`Expected to see "${text}", but it isn't on the page.`);
  return found;
}

async function glide(locator: Locator): Promise<void> {
  await locator.evaluate((el) => (getComputedStyle(el).display === 'contents' ? el.parentElement ?? el : el).scrollIntoView({ behavior: 'smooth', block: 'center' }), undefined, { timeout: TIMEOUT });
  await locator.page().waitForTimeout(SCROLL_PAUSE);
  await standStill(locator, TIMEOUT);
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

async function show(locator: Locator, seen: Seen): Promise<void> {
  await glide(locator);
  await notice(locator, await locator.evaluate(ringAround, undefined, { timeout: TIMEOUT }), seen);
}

async function showFramed(locator: Locator, seen: Seen): Promise<void> {
  await glide(locator);
  const box = await locator.boundingBox({ timeout: TIMEOUT });
  if (box) seen(box);
}

type Found = 'loaded' | 'broken';

async function markPicture([name, mark]: readonly [string, string]): Promise<Found | null> {
  for (const old of document.querySelectorAll(`[${mark}]`)) old.removeAttribute(mark);
  const matches = [...document.querySelectorAll('body, body *')].filter((el) => {
    const img = el instanceof HTMLImageElement ? el : null;
    const choices = img?.parentElement instanceof HTMLPictureElement ? [...img.parentElement.querySelectorAll('source')] : [];
    const source = img?.currentSrc || [img?.src, img?.srcset, ...choices.map(({ srcset }) => srcset)].join(' ');
    return el.checkVisibility({ visibilityProperty: true }) && `${getComputedStyle(el).backgroundImage} ${source}`.includes(name);
  });
  for (const el of matches) {
    const isLoaded = !(el instanceof HTMLImageElement) || (el.complete && await el.decode().then(() => true, () => false));
    if (!isLoaded) continue;
    el.setAttribute(mark, '');
    return 'loaded';
  }
  for (const el of matches) {
    if (el instanceof HTMLImageElement && !el.complete) el.scrollIntoView({ block: 'center' });
    await new Promise((resolve) => { setTimeout(resolve, 50); });
  }
  return matches.length > 0 ? 'broken' : null;
}

async function see(page: Page, text: string, seen: Seen): Promise<void> {
  const { locator, framed } = await findText(page, text);
  await (framed ? showFramed(locator, seen) : show(locator, seen));
}

async function seePicture(page: Page, name: string, seen: Seen): Promise<void> {
  let found: Found | null = null;
  await until(async () => {
    found = await page.evaluate(markPicture, [name, PICTURE_MARK] as const);
    return found === 'loaded' ? found : null;
  });
  if (found === 'broken') throw new Error(`Expected to see a picture named "${name}", but it didn't load.`);
  if (!found) throw new Error(`Expected to see a picture named "${name}", but no visible picture has it in its file name.`);
  await show(page.locator(`[${PICTURE_MARK}]`).first(), seen);
}

type Sight = 'shown' | 'gone' | 'moving';

async function sightOf(page: Page, text: string, look = visibleText): Promise<Sight> {
  try {
    return (await look(page, text)) ? 'shown' : 'gone';
  } catch (error) {
    if (movedOn(error)) return 'moving';
    throw error;
  }
}

async function onceStill(page: Page, text: string): Promise<Sight> {
  if (!(await quiet(page, TIMEOUT, true))) throw new CouldNotRun(`A request was still waiting for an answer after ${TIMEOUT / 1000} seconds, so what is missing says nothing.`);
  const gone = await until(async () => ((await sightOf(page, text)) === 'gone' ? true : null));
  if (!gone) return (await sightOf(page, text)) === 'moving' ? 'moving' : 'shown';
  const changed = await until(async () => {
    const now = await sightOf(page, text);
    return now === 'gone' ? null : now;
  }, STAYS_AWAY);
  return changed ?? sightOf(page, text, textAnywhere);
}

async function notSee(page: Page, text: string): Promise<void> {
  await page.waitForTimeout(SETTLE_PAUSE);
  const now = await until(async () => {
    const sight = await onceStill(page, text);
    return sight === 'moving' ? null : sight;
  });
  if (now === null) throw new CouldNotRun('The app kept opening other pages, so what is missing says nothing.');
  if (now === 'shown') throw new Error(`Expected not to see "${text}", but it is on the page.`);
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
