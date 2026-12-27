import type { Frame, Locator, Page } from 'playwright';
import type { Step } from '../format/criteria.ts';
import { alike } from './alike.ts';
import { CouldNotRun } from './errors.ts';
import { besideOf, chooseFrom, type Field, fieldsNamed, isDropDown, isField, offers, type Press, typeInto } from './fields.ts';
import type { Spot } from './focus.ts';
import { ringAround } from './overlay.ts';
import { beforeClick, click, movedOn, onceLoaded, open, PATIENCE, patiently, quiet, TIMEOUT, until } from './page.ts';
import { moveTo } from './pointer.ts';
import { LARGE_ENOUGH, passesOn, REACH, whatCovers } from './reach.ts';
import { whileScrolledTo } from './reveal.ts';
import { saidWays, type Said } from './said.ts';
import { SIGHT, windowsInSight } from './sight.ts';
import { standStill, surroundingsOf } from './surroundings.ts';
import { unwritten } from './unwritten.ts';
import { isWhole, LETTERS, placesOf } from './whole.ts';

const SCROLL_PAUSE = 600;
const SETTLE_PAUSE = 300;
const STAYS_AWAY = 1000;
const FIRST_COMES_FREE = 1000;
const PICTURE_MARK = 'data-doubletake-picture';

export const keysOf = (keys: string): string => (/shift/i.test(keys) ? keys : keys.replace(/(?<=\+)[A-Z]$/, (letter) => letter.toLowerCase()));

type Seen = (spot: Spot) => void;

export interface Way {
  locator: Locator;
  how: 'button' | 'link' | 'label' | 'text' | Field['how'];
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
    const at = way.how === 'beside' ? (await visible.evaluateAll(whatCovers, LARGE_ENOUGH)).indexOf(null) : Math.min(await visible.count(), 1) - 1;
    if (at >= 0) return { ...way, locator: visible.nth(at) };
  }
  return null;
}

interface Place {
  locator: Locator;
  where: 'page' | 'field' | 'text area' | 'stylesheet';
}

type Look = (page: Page | Frame, text: string) => Promise<Place | null>;

async function writtenIn(page: Page | Frame, text: string, whole: boolean): Promise<Place | null> {
  const named = page.getByText(alike(text));
  const windows = await named.evaluateAll(windowsInSight, { ...SIGHT, text });
  const places = whole ? await named.evaluateAll(placesOf, { ...LETTERS, text }) : [];
  const at = windows.findIndex((window, i) => window !== null && isWhole(places[i] ?? [], window));
  return at === -1 ? null : { locator: named.nth(at), where: 'page' };
}

const partly: Look = (page, text) => writtenIn(page, text, false);

const forSee: Look = async (page, text) => (await writtenIn(page, text, true)) ?? unwritten(page, text, ['text area', 'stylesheet']);

const forNotSee: Look = async (page, text) => (await partly(page, text)) ?? unwritten(page, text, ['field', 'text area', 'stylesheet']);

async function isShown(frame: Frame): Promise<boolean> {
  const parent = frame.parentFrame();
  if (!parent) return true;
  const [window] = await (await frame.frameElement()).evaluate(windowsInSight, { ...SIGHT, text: '' });
  return !!window && isShown(parent);
}

interface Text extends Place {
  framed: boolean;
}

const loadedFrames = (page: Page): Frame[] => page.frames().filter((frame) => frame === page.mainFrame() || frame.url() !== '');

async function visibleText(page: Page, text: string, lookIn: Look): Promise<Text | null> {
  for (const frame of loadedFrames(page)) {
    const framed = frame !== page.mainFrame();
    const look = async (): Promise<Place | null> => ((await isShown(frame)) ? lookIn(frame, text) : null);
    const found = framed ? await look().catch(() => null) : await lookIn(page, text);
    if (found) return { ...found, framed };
  }
  return null;
}

const PRESSED = ':is(button, a[href], [role=button], [role=link], input[type=button], input[type=submit], input[type=reset])';

const leadsToField: Ways = (page, said) => waysToSay(page, said)
  .filter(({ how }) => how === 'label' || how === 'text')
  .map(({ how, locator }) => ({ how, locator: locator.and(page.locator(`:not(${PRESSED}, ${PRESSED} *)`)) }));

export const fieldWays: Ways[] = [(page, said) => [...fieldsNamed(page, said), ...leadsToField(page, said)]];

const dropDownWays: Ways[] = [fieldsNamed, waysToSay];

const AFTER_FIELDS = [['button', 'link'], ['label'], ['text']];

function turnOf({ how, said }: Way): number {
  if (said.exact) return 0;
  return isField(how) ? 1 : 2 + AFTER_FIELDS.findIndex((kinds) => kinds.includes(how));
}

function allWays(page: Page, text: string, inOrder: Ways[]): Way[] {
  const words = saidWays(text);
  return inOrder.flatMap((ways) => words.flatMap((said) => ways(page, said).map((way) => ({ ...way, said }))).toSorted((a, b) => turnOf(a) - turnOf(b)));
}

const visibleWay = (page: Page, text: string, inOrder: Ways[]): Promise<Way | null> => firstVisible(allWays(page, text, inOrder));

function known(way: Way | null, text: string): Way {
  if (!way) throw new Error(`Nothing on the page says "${text}".`);
  return way;
}

async function firstFree(ways: Way[], onlyFirst: boolean): Promise<Way | null> {
  const looked = await Promise.all(ways.map(async ({ locator, ...way }) => {
    const visible = locator.filter({ visible: true });
    return { way, visible, covers: await visible.evaluateAll(whatCovers, way.how === 'beside' ? LARGE_ENOUGH : REACH) };
  }));
  const [first, ...others] = looked.filter(({ covers }) => covers.length > 0);
  if (!first) return null;
  const options = onlyFirst ? [{ ...first, covers: first.covers.slice(0, 1) }] : [first, ...others.filter(({ way }) => way.said === first.way.said)];
  const free = options.find(({ covers }) => covers.includes(null));
  return free ? { ...free.way, locator: free.visible.nth(free.covers.indexOf(null)) } : null;
}

export async function findToPoint(page: Page, text: string, ways: Ways[] = [waysToSay]): Promise<Way> {
  const start = Date.now();
  const free = await onceLoaded(page, () => firstFree(allWays(page, text, ways), Date.now() - start < FIRST_COMES_FREE));
  return free ?? known(await visibleWay(page, text, ways), text);
}

export async function findWay(page: Page, text: string, ways: Ways[] = [waysToSay]): Promise<Way> {
  return known(await onceLoaded(page, () => visibleWay(page, text, ways)), text);
}

export interface Offering {
  way: Way;
  dropDown: Locator;
  beside: boolean;
}

async function offeringOf(way: Way, option: string): Promise<Offering | null> {
  const besides = besideOf(way.locator);
  const [covered = 'nothing there'] = await besides.evaluateAll(whatCovers, LARGE_ENOUGH);
  if (!isField(way.how) || (await isDropDown(way.locator)) || covered !== null) return (await offers(way.locator, option)) ? { way, dropDown: way.locator, beside: false } : null;
  return (await offers(besides, option)) ? { way, dropDown: besides, beside: true } : null;
}

export async function findOffering(page: Page, option: string, field: string): Promise<Offering> {
  const offering = await onceLoaded(page, async () => {
    const way = await visibleWay(page, field, dropDownWays);
    return way && (await offeringOf(way, option)) ? visibleWay(page, field, dropDownWays).then((again) => again && offeringOf(again, option)) : null;
  });
  if (offering) return offering;
  const way = known(await visibleWay(page, field, dropDownWays), field);
  return { way, dropDown: way.locator, beside: false };
}

const find = async (page: Page, text: string): Promise<Locator> => (await findWay(page, text)).locator;

async function scrolledTo(page: Page, text: string, lookIn: Look): ReturnType<typeof visibleText> {
  for (const frame of loadedFrames(page)) {
    const found = await whileScrolledTo(frame.getByText(alike(text)), () => visibleText(page, text, lookIn)).catch((error: unknown) => {
      if (frame === page.mainFrame() || movedOn(error)) throw error;
      return null;
    });
    if (found) return found;
  }
  return null;
}

const textAnywhere = async (page: Page, text: string, lookIn: Look): ReturnType<typeof visibleText> => (await visibleText(page, text, lookIn)) ?? scrolledTo(page, text, lookIn);

export async function findText(page: Page, text: string): Promise<Text> {
  const found = await onceLoaded(page, () => textAnywhere(page, text, forSee).catch((error: unknown) => {
    if (movedOn(error)) return null;
    throw error;
  }));
  if (!found) throw new Error(`Expected to see "${text}", but ${(await visibleText(page, text, partly)) ? 'a part of it is cut off' : "it isn't on the page"}.`);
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

async function reach(page: Page, text: string, { ways, seen }: { ways?: Ways[]; seen: Seen }, act: (target: Locator, press: Press) => Promise<void>): Promise<void> {
  const target = await point(page, await findToPoint(page, text, ways), seen);
  const press: Press = (by) => patiently(page, async () => by({ force: (await passesOn(target)) && (await target.isEnabled()), timeout: TIMEOUT })).catch(async (error: unknown) => {
    if (!beforeClick(error)) throw error;
    const cover = (await target.evaluateAll(whatCovers, REACH))[0];
    if (typeof cover !== 'string') throw error;
    throw new Error(`"${text}" is on the page, but ${cover}, so a visitor can't click it.`);
  });
  await act(target, press);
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
  await onceLoaded(page, async () => {
    found = await page.evaluate(markPicture, [name, PICTURE_MARK] as const);
    return found === 'loaded' ? found : null;
  });
  if (found === 'broken') throw new Error(`Expected to see a picture named "${name}", but it didn't load.`);
  if (!found) throw new Error(`Expected to see a picture named "${name}", but no visible picture has it in its file name.`);
  await show(page.locator(`[${PICTURE_MARK}]`).first(), seen);
}

type Sight = Place['where'] | 'gone' | 'moving';

async function sightOf(page: Page, text: string, look = visibleText): Promise<Sight> {
  try {
    return (await look(page, text, forNotSee))?.where ?? 'gone';
  } catch (error) {
    if (movedOn(error)) return 'moving';
    throw error;
  }
}

async function onceStill(page: Page, text: string): Promise<Sight> {
  if (!(await quiet(page, PATIENCE, true))) throw new CouldNotRun(`A request was still waiting for an answer after ${PATIENCE / 1000} seconds, so what is missing says nothing.`);
  const gone = await until(async () => ((await sightOf(page, text)) === 'gone' ? true : null));
  if (!gone) return sightOf(page, text).then((late) => (late === 'gone' ? 'page' : late));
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
  if (now !== 'gone') throw new Error(`Expected not to see "${text}", but ${now === 'field' || now === 'text area' ? 'a field shows it' : 'it is on the page'}.`);
}

interface Inputs {
  first: string;
  second: string;
  origin: string;
  seen: Seen;
}

export async function onlyIntoField(page: Page, field: string): Promise<void> {
  if (await onceLoaded(page, () => visibleWay(page, field, fieldWays))) return;
  known(await visibleWay(page, field, [waysToSay]), field);
  throw new Error(`Expected a field to type in, but "${field}" is a button or a link. If it opens a field, click it first, and then type into that field by its own name.`);
}

async function type(page: Page, { first: text, second: field, seen }: Inputs): Promise<void> {
  await onlyIntoField(page, field);
  await reach(page, field, { ways: fieldWays, seen }, (target, press) => typeInto(target, text, { field, press }));
}

async function choose(page: Page, { first: option, second: field, seen }: Inputs): Promise<void> {
  const { way, dropDown } = await findOffering(page, option, field);
  const target = await point(page, { ...way, locator: dropDown }, seen);
  await patiently(page, () => chooseFrom(target, option, field));
}

type Action = (page: Page, args: Inputs) => Promise<void>;

const ACTIONS: Record<Exclude<Step['verb'], 'wait'>, Action> = {
  'go to': async (page, { first, origin }) => { await open(page, origin, first); },
  click: (page, { first, seen }) => reach(page, first, { seen }, (target, press) => press((how) => click(target, how))),
  hover: (page, { first, seen }) => reach(page, first, { seen }, (target, press) => press((how) => target.hover(how))),
  type,
  choose,
  press: (page, { first }) => page.keyboard.press(keysOf(first)),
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
