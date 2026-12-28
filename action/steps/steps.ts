import { errors, type Frame, type Locator, type Page } from 'playwright';
import type { Step } from '../../format/criteria.ts';
import { alike } from './spellings.ts';
import { CouldNotRun } from '../errors.ts';
import { chooseFrom, type Field, dropDownsNamed, fieldsNamed, isField, offers, type Press, typeInto } from './fields.ts';
import type { Spot } from '../film/close-up.ts';
import { ringAround } from '../film/overlay.ts';
import { beforeClick, click, movedOn, onceLoaded, onOnePage, open, PATIENCE, patiently, quiet, TIMEOUT, until } from '../browser/page.ts';
import { moveTo } from '../film/pointer.ts';
import { CONTROLS, isOff, passesOn, PRESSED, pressesButton, REACH, whatCovers } from './clickable.ts';
import { whileScrolledTo } from '../sight/scroll-to-text.ts';
import { saidWays, type Said } from './name-forms.ts';
import { SNAPSHOT, takeSnapshot, visibleAreas } from '../sight/visible-area.ts';
import { isInView, standStill, surroundingsOf } from '../sight/surroundings.ts';
import { styledWith, unwritten } from '../sight/unwritten-text.ts';
import { isWhole, LETTERS, placesOf } from '../sight/cut-off.ts';

const SCROLL_PAUSE = 600;
const SETTLE_PAUSE = 300;
const STAYS_AWAY = 1000;
const GONE = 1000;
const FIRST_COMES_FREE = 1000;
const PICTURE_MARK = 'data-doubletake-picture';

export const keysOf = (keys: string): string => (/shift/i.test(keys) ? keys : keys.replace(/(?<=\+)[A-Z]$/, (letter) => letter.toLowerCase()));

type Seen = (spot: Spot) => void;

export interface Way {
  locator: Locator;
  how: 'button' | 'link' | 'heading' | 'label' | 'text' | 'title' | Field['how'];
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

interface Place {
  locator: Locator;
  where: 'page' | 'field' | 'text area' | 'stylesheet' | 'cut off';
}

type Look = (page: Page | Frame, text: string) => Promise<Place | null>;

async function writtenIn(page: Page | Frame, text: string, whole: boolean): Promise<Place | null> {
  const named = page.getByText(alike(text));
  const areas = visibleAreas(await named.evaluateAll(takeSnapshot, { ...SNAPSHOT, text }));
  const places = whole ? await named.evaluateAll(placesOf, { ...LETTERS, text }) : [];
  const at = areas.findIndex((area, i) => area !== null && isWhole(places[i] ?? [], area));
  return at === -1 ? null : { locator: named.nth(at), where: 'page' };
}

const partly: Look = async (page, text) => (await writtenIn(page, text, false)) ?? unwritten(page, text, ['cut off']);

const forSee: Look = async (page, text) => (await writtenIn(page, text, true)) ?? unwritten(page, text, ['text area', 'stylesheet']);

const forNotSee: Look = async (page, text) => (await partly(page, text)) ?? unwritten(page, text, ['field', 'text area', 'stylesheet']);

async function isShown(frame: Frame): Promise<boolean> {
  const parent = frame.parentFrame();
  if (!parent) return true;
  const [area] = visibleAreas(await (await frame.frameElement()).evaluate(takeSnapshot, { ...SNAPSHOT, text: '' }));
  return !!area && isShown(parent);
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

const without = (left: string, ways: Ways): Ways => (page, said) => ways(page, said).map(({ how, locator }) => ({ how, locator: locator.and(page.locator(`:not(${left})`)) }));

const fieldsToType = without(PRESSED, fieldsNamed);
const leadsToField = without(`${PRESSED}, ${PRESSED} *`, (page, said) => waysToSay(page, said).filter(({ how }) => how === 'label' || how === 'text'));

const fieldWays: Ways[] = [(page, said) => [...fieldsToType(page, said), ...leadsToField(page, said)]];

const onlyFields: Ways[] = [fieldsToType];

const dropDownWays: Ways[] = [dropDownsNamed, fieldsNamed, waysToSay];

const AFTER_FIELDS = [['button', 'link'], ['label'], ['text'], ['title']];

const kindOf = (how: string): number => (isField(how) ? 0 : 1 + AFTER_FIELDS.findIndex((kinds) => kinds.includes(how)));

function turnOf({ how, said }: Way): number {
  if (said.exact) return 0;
  return 1 + kindOf(how);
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

const inControl = (page: Page): Locator => page.locator(`:is(${CONTROLS}), :is(${CONTROLS}) *`);

const titled: Ways = (page, { name, exact }) => [{ how: 'title', locator: page.getByTitle(name, { exact }).and(inControl(page)) }];

const pointWays: Ways[] = [waysToSay, titled];

async function freeOf({ locator, ...way }: Way, mayBeOff: boolean): Promise<Way | null> {
  const visible = locator.filter({ visible: true });
  for (const [at, cover] of (await visible.evaluateAll(whatCovers, REACH)).entries()) {
    if (cover === null && (mayBeOff || !(await isOff(visible.nth(at))))) return { ...way, locator: visible.nth(at) };
  }
  return null;
}

async function firstFree(page: Page, ways: Way[], { onlyFirst, mayBeOff }: { onlyFirst: boolean; mayBeOff: boolean }): Promise<Way | null> {
  const first = await firstVisible(ways);
  if (!first) return null;
  const free = await freeOf(first, mayBeOff);
  if (free || onlyFirst) return free && first;
  for (const way of ways.filter(({ said, how }) => said === first.said && kindOf(how) === kindOf(first.how))) {
    const other = await freeOf(way.how === 'text' ? { ...way, locator: way.locator.and(inControl(page)) } : way, mayBeOff);
    if (other) return other;
  }
  return null;
}

const outOfReach = (text: string, why: string): Error => new Error(`"${text}" is on the page, but ${why}, so a visitor can't click it.`);

export async function findToPoint(page: Page, text: string, { ways = pointWays, mayBeOff = false } = {}): Promise<Way> {
  const start = Date.now();
  const free = await onceLoaded(page, () => {
    const justLooked = Date.now() - start < FIRST_COMES_FREE;
    return firstFree(page, allWays(page, text, justLooked ? ways.filter((way) => way !== titled) : ways), { onlyFirst: justLooked, mayBeOff });
  });
  const way = free ?? known(await visibleWay(page, text, ways), text);
  if (!free && !mayBeOff && (await isOff(way.locator))) throw outOfReach(text, 'it is disabled');
  return way;
}

export const findToHover = (page: Page, text: string): Promise<Way> => findToPoint(page, text, { mayBeOff: true });

async function findWay(page: Page, text: string, ways: Ways[] = [waysToSay]): Promise<Way> {
  return known(await onceLoaded(page, () => visibleWay(page, text, ways)), text);
}

export async function findOffering(page: Page, option: string, field: string): Promise<Way> {
  const offering = await onceLoaded(page, async () => {
    const way = await visibleWay(page, field, dropDownWays);
    return way && (await offers(way.locator, option)) ? visibleWay(page, field, dropDownWays) : null;
  });
  return offering ?? known(await visibleWay(page, field, dropDownWays), field);
}

const headingFirst: Ways = (page, said) => [...(said.whole ? [{ how: 'heading' as const, locator: page.getByRole('heading', { name: said.name, exact: said.exact }) }] : []), ...waysToSay(page, said)];

export const findToScrollTo = (page: Page, text: string): Promise<Way> => findWay(page, text, [headingFirst]);

async function scrolledTo(page: Page, text: string, lookIn: Look): ReturnType<typeof visibleText> {
  for (const frame of loadedFrames(page)) {
    const found = await styledWith(frame, text).then((styled) => whileScrolledTo([frame.getByText(alike(text)), ...styled], () => visibleText(page, text, lookIn))).catch((error: unknown) => {
      if (frame === page.mainFrame() || movedOn(error)) throw error;
      return null;
    });
    if (found) return found;
  }
  return null;
}

const textAnywhere = async (page: Page, text: string, lookIn: Look): ReturnType<typeof visibleText> => (await visibleText(page, text, lookIn)) ?? scrolledTo(page, text, lookIn);

export async function findText(page: Page, text: string): Promise<Text> {
  const found = await onceLoaded(page, () => textAnywhere(page, text, forSee));
  if (!found) throw new Error(`Expected to see "${text}", but ${(await visibleText(page, text, partly).catch(() => null)) ? 'a part of it is cut off' : "it isn't on the page"}.`);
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

async function reach(page: Page, text: string, { findIt = findToPoint, seen, mayBeOff = false }: { findIt?: (page: Page, text: string) => Promise<Way>; seen: Seen; mayBeOff?: boolean }, act: (target: Locator, press: Press) => Promise<void>): Promise<void> {
  await onOnePage(async (acts) => {
    const target = await point(page, await findIt(page, text), seen);
    const press: Press = (by) => patiently(page, async () => {
      acts(false);
      const force = (await passesOn(target)) && (await target.isEnabled());
      acts(true);
      await by({ force, timeout: TIMEOUT });
    }).catch(async (error: unknown) => {
      if (!beforeClick(error)) throw error;
      const [cover] = !mayBeOff && (await isOff(target).catch(() => false)) ? ['it is disabled'] : await target.evaluateAll(whatCovers, REACH).catch(() => []);
      if (typeof cover !== 'string') throw error;
      throw outOfReach(text, cover);
    });
    await act(target, press);
  });
}

const isGone = (error: unknown): boolean => error instanceof errors.TimeoutError;

async function placeInView(locator: Locator): Promise<Spot | null> {
  const box = await locator.boundingBox({ timeout: GONE });
  return box && (await isInView(locator, GONE)) ? box : null;
}

const hasSize = (spot: Spot | null): spot is Spot => spot !== null && spot.width > 0 && spot.height > 0;

const isInSight = async (locator: Locator): Promise<boolean> =>
  visibleAreas(await locator.evaluate(takeSnapshot, { ...SNAPSHOT, text: '', asBox: '*' }, { timeout: GONE }))[0] !== null;

const isDrawn = (locator: Locator): Promise<boolean> =>
  locator.evaluate((el) => {
    const inside = document.createRange();
    inside.selectNodeContents(el);
    return el.getClientRects().length + inside.getClientRects().length > 0;
  }, undefined, { timeout: GONE });

async function scrollToSeen(locator: Locator): Promise<void> {
  const before = await isInSight(locator);
  await glide(locator);
  if (!(await (before ? isInSight : isDrawn)(locator))) throw new errors.TimeoutError('hidden');
}

async function show(locator: Locator, seen: Seen, measure: () => Promise<Spot | null>): Promise<void> {
  const inView = await placeInView(locator);
  if (!inView) await scrollToSeen(locator);
  const now = inView ? await standStill(locator, GONE).then(measure).catch((error: unknown) => {
    if (!isGone(error)) throw error;
    return null;
  }) : await measure();
  const spot = hasSize(now) ? now : inView ?? now;
  if (spot) seen(spot);
}

const showRing = (locator: Locator, seen: Seen): Promise<void> =>
  show(locator, seen, async () => {
    const ring = await locator.evaluate(ringAround, undefined, { timeout: GONE });
    for (const near of await surroundingsOf(locator, GONE)) if (hasSize(near)) seen(near);
    return ring;
  });

const showFramed = (locator: Locator, seen: Seen): Promise<void> => show(locator, seen, () => locator.boundingBox({ timeout: GONE }));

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

const goneAgain = (what: string) => (error: unknown): never => {
  throw isGone(error) ? new Error(`Expected to see ${what}, but it was gone again before the clip could show it.`) : error;
};

async function see(page: Page, text: string, seen: Seen): Promise<void> {
  const { locator, framed } = await findText(page, text);
  await (framed ? showFramed : showRing)(locator, seen).catch(goneAgain(`"${text}"`));
}

async function seePicture(page: Page, name: string, seen: Seen): Promise<void> {
  let found: Found | null = null;
  await onceLoaded(page, async () => {
    found = await page.evaluate(markPicture, [name, PICTURE_MARK] as const);
    return found === 'loaded' ? found : null;
  });
  if (found === 'broken') throw new Error(`Expected to see a picture named "${name}", but it didn't load.`);
  if (!found) throw new Error(`Expected to see a picture named "${name}", but no visible picture has it in its file name.`);
  await showRing(page.locator(`[${PICTURE_MARK}]`).first(), seen).catch(goneAgain(`a picture named "${name}"`));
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

export async function findToType(page: Page, field: string): Promise<Way> {
  for (const ways of [fieldWays, onlyFields]) {
    if (!(await onceLoaded(page, () => visibleWay(page, field, ways)))) break;
    const way = await findToPoint(page, field, { ways });
    if (isField(way.how) || !(await pressesButton(way.locator))) return way;
  }
  known(await visibleWay(page, field, [waysToSay]), field);
  throw new Error(`Expected a field to type in, but "${field}" is a button or a link. If it opens a field, click it first, and then type into that field by its own name.`);
}

async function type(page: Page, { first: text, second: field, seen }: Inputs): Promise<void> {
  await reach(page, field, { findIt: findToType, seen }, (target, press) => typeInto(target, text, { field, press }));
}

async function choose(page: Page, { first: option, second: field, seen }: Inputs): Promise<void> {
  await onOnePage(async (acts) => {
    const target = await point(page, await findOffering(page, option, field), seen);
    acts(true);
    await patiently(page, () => chooseFrom(target, option, field));
  });
}

type Action = (page: Page, args: Inputs) => Promise<void>;

const ACTIONS: Record<Exclude<Step['verb'], 'wait'>, Action> = {
  'go to': async (page, { first, origin }) => { await open(page, origin, first); },
  click: (page, { first, seen }) => reach(page, first, { seen }, (target, press) => press((how) => click(target, how))),
  hover: (page, { first, seen }) => reach(page, first, { findIt: findToHover, seen, mayBeOff: true }, (target, press) => press((how) => target.hover(how))),
  type,
  choose,
  press: (page, { first }) => page.keyboard.press(keysOf(first)),
  'scroll to': async (page, { first }) => glide((await findToScrollTo(page, first)).locator),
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
