import { errors, type Frame, type Locator, type Page } from 'playwright';
import type { State, Step } from '../../format/criteria.ts';
import { inAnySpelling } from './spellings.ts';
import { CouldNotRun } from '../errors.ts';
import { chooseFrom, type Field, dropDownsNamed, fieldsNamed, isField, offers, type Press, typeInto } from './fields.ts';
import type { Spot } from '../film/close-up.ts';
import { ringAround } from '../film/overlay.ts';
import { beforeClick, click, pageChanged, onceLoaded, retryOnNewPage, open, PATIENCE, patiently, quiet, TIMEOUT, until } from '../browser/page.ts';
import { cue } from '../film/cue.ts';
import { dragTo, moveTo } from '../film/pointer.ts';
import { areThere, type End, pathBetween, type Point } from './drag.ts';
import { CONTROLS, isOff, clickGoesThrough, BUTTONS_AND_LINKS, pressesButton, CLICK_RULES, whyNotClickable } from './clickable.ts';
import { whileScrolledTo } from '../sight/scroll-to-text.ts';
import { nameForms, type NameForm } from './name-forms.ts';
import type { Area, Named } from './area.ts';
import { areaOf, framesInRow, onlyInRow, ringRow, rowSays, whileRowIsMarked, whyNoRow } from './row.ts';
import { findRows, markedRow } from './find-row.ts';
import { type Answer, CANNOT_TELL, choicesOf, statesOf } from './state.ts';
import { SNAPSHOT, takeSnapshot, visibleAreas } from '../sight/visible-area.ts';
import { isInView, standStill, surroundingsOf } from '../sight/surroundings.ts';
import { elementsStyledWith, findUnwrittenText } from '../sight/unwritten-text.ts';
import { isWhole, LETTER_RULES, measureLetters } from '../sight/cut-off.ts';

const scrollsLess = new WeakSet<Page>();
const SCROLL_PAUSE = 600;
const SETTLE_PAUSE = 300;
const STAYS_AWAY = 1000;
const GONE = 1000;
const FIRST_COMES_FREE = 1000;
const PICTURE_MARK = 'data-doubletake-picture';

export const keysOf = (keys: string): string => (/shift/i.test(keys) ? keys : keys.replace(/(?<=\+)[A-Z]$/, (letter) => letter.toLowerCase()));

type Seen = (spot: Spot) => void;

export interface Match {
  locator: Locator;
  how: 'button' | 'link' | 'heading' | 'label' | 'text' | 'title' | Field['how'];
  form: NameForm;
}

type FindMatches = (page: Area, form: NameForm) => Omit<Match, 'form'>[];

const byName: FindMatches = (page, { name, exact }) => [
  { how: 'button', locator: page.getByRole('button', { name, exact }) },
  { how: 'link', locator: page.getByRole('link', { name, exact }) },
  { how: 'label', locator: page.getByLabel(name, { exact }) },
  { how: 'text', locator: page.getByText(name, { exact }) },
];

async function firstVisible(matches: Match[]): Promise<Match | null> {
  for (const { locator, ...match } of matches) {
    const visible = locator.filter({ visible: true });
    if ((await visible.count()) > 0) return { ...match, locator: visible.first() };
  }
  return null;
}

interface Place {
  locator: Locator;
  where: 'page' | 'field' | 'text area' | 'stylesheet' | 'cut off';
}

type FindPlace = (page: Area, text: string) => Promise<Place | null>;

async function writtenIn(page: Area, text: string, whole: boolean): Promise<Place | null> {
  const named = page.getByText(inAnySpelling(text));
  const areas = visibleAreas(await named.evaluateAll(takeSnapshot, { ...SNAPSHOT, text }));
  const places = whole ? await named.evaluateAll(measureLetters, { ...LETTER_RULES, text }) : [];
  const at = areas.findIndex((area, i) => area !== null && isWhole(places[i] ?? [], area));
  return at === -1 ? null : { locator: named.nth(at), where: 'page' };
}

const partly: FindPlace = async (page, text) => (await writtenIn(page, text, false)) ?? findUnwrittenText(page, text, ['cut off']);

const forSee: FindPlace = async (page, text) => (await writtenIn(page, text, true)) ?? findUnwrittenText(page, text, ['text area', 'stylesheet']);

const forNotSee: FindPlace = async (page, text) => (await partly(page, text)) ?? findUnwrittenText(page, text, ['field', 'text area', 'stylesheet']);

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

const onceInArea = <T>(page: Page, { row }: Named, look: (area: Area) => Promise<T | null>): Promise<T | null> =>
  onceLoaded(page, async () => {
    const area = await areaOf(page, row);
    return area && look(area);
  });

async function framesToRead(page: Page, row: string | undefined): Promise<Frame[]> {
  const loaded = loadedFrames(page);
  if (row === undefined) return loaded;
  const inside = await framesInRow(page);
  return loaded.filter((frame) => frame === page.mainFrame() || inside.includes(frame));
}

async function visibleText(page: Page, { text, row }: Named, lookIn: FindPlace): Promise<Text | null> {
  const area = await areaOf(page, row);
  if (!area) return null;
  for (const frame of await framesToRead(page, row)) {
    const framed = frame !== page.mainFrame();
    const look = async (): Promise<Place | null> => ((await isShown(frame)) ? lookIn(frame, text) : null);
    const found = framed ? await look().catch(() => null) : await lookIn(area, text);
    if (found) return { ...found, framed };
  }
  return null;
}

const without = (left: string, find: FindMatches): FindMatches => (page, form) => find(page, form).map(({ how, locator }) => ({ how, locator: locator.and(page.locator(`:not(${left})`)) }));

const fieldsToType = without(BUTTONS_AND_LINKS, fieldsNamed);
const leadsToField = without(`${BUTTONS_AND_LINKS}, ${BUTTONS_AND_LINKS} *`, (page, form) => byName(page, form).filter(({ how }) => how === 'label' || how === 'text'));

const toFindFields: FindMatches[] = [(page, form) => [...fieldsToType(page, form), ...leadsToField(page, form)]];

const toFindOnlyFields: FindMatches[] = [fieldsToType];

const toFindDropDowns: FindMatches[] = [dropDownsNamed, fieldsNamed, byName];

const AFTER_FIELDS = [['button', 'link'], ['label'], ['text'], ['title']];

const kindOf = (how: string): number => (isField(how) ? 0 : 1 + AFTER_FIELDS.findIndex((kinds) => kinds.includes(how)));

function priorityOf({ how, form }: Match): number {
  if (form.exact) return 0;
  return 1 + kindOf(how);
}

function allMatches(page: Area, text: string, inOrder: FindMatches[]): Match[] {
  const words = nameForms(text);
  return inOrder.flatMap((find) => words.flatMap((form) => find(page, form).map((match) => ({ ...match, form }))).toSorted((a, b) => priorityOf(a) - priorityOf(b)));
}

const visibleMatch = (page: Area, text: string, inOrder: FindMatches[]): Promise<Match | null> => firstVisible(allMatches(page, text, inOrder));

async function mustBeClearArea(page: Page, row: string | undefined): Promise<Area> {
  const area = await areaOf(page, row);
  if (area) return area;
  throw new Error((await whyNoRow(page, row ?? '')) ?? `The row or card with "${row}" kept going away.`);
}

async function mustExist(page: Page, { text, row }: Named, inOrder: FindMatches[]): Promise<Match> {
  const match = await visibleMatch(await mustBeClearArea(page, row), text, inOrder);
  if (match) return match;
  throw new Error(row === undefined ? `Nothing on the page says "${text}".` : `Nothing in the row or card with "${row}" says "${text}". It says "${await rowSays(page, GONE)}".`);
}

const inControl = (page: Area): Locator => page.locator(`:is(${CONTROLS}), :is(${CONTROLS}) *`);

const byTitle: FindMatches = (page, { name, exact }) => [{ how: 'title', locator: page.getByTitle(name, { exact }).and(inControl(page)) }];

const toFindTargets: FindMatches[] = [byName, byTitle];

async function firstClickable({ locator, ...match }: Match, mayBeOff: boolean): Promise<Match | null> {
  const visible = locator.filter({ visible: true });
  for (const [at, cover] of (await visible.evaluateAll(whyNotClickable, CLICK_RULES)).entries()) {
    if (cover === null && (mayBeOff || !(await isOff(visible.nth(at))))) return { ...match, locator: visible.nth(at) };
  }
  return null;
}

async function bestClickable(page: Area, matches: Match[], { onlyFirst, mayBeOff }: { onlyFirst: boolean; mayBeOff: boolean }): Promise<Match | null> {
  const first = await firstVisible(matches);
  if (!first) return null;
  const free = await firstClickable(first, mayBeOff);
  if (free || onlyFirst) return free && first;
  for (const match of matches.filter(({ form, how }) => form === first.form && kindOf(how) === kindOf(first.how))) {
    const other = await firstClickable(match.how === 'text' ? { ...match, locator: match.locator.and(inControl(page)) } : match, mayBeOff);
    if (other) return other;
  }
  return null;
}

const outOfReach = (text: string, why: string): Error => new Error(`"${text}" is on the page, but ${why}, so a visitor can't click it.`);

export async function findToPoint(page: Page, named: Named, { finders = toFindTargets, mayBeOff = false } = {}): Promise<Match> {
  const start = Date.now();
  const { text } = named;
  const free = await onceInArea(page, named, (area) => {
    const justLooked = Date.now() - start < FIRST_COMES_FREE;
    return bestClickable(area, allMatches(area, text, justLooked ? finders.filter((find) => find !== byTitle) : finders), { onlyFirst: justLooked, mayBeOff });
  });
  const match = free ?? await mustExist(page, named, finders);
  if (!free && !mayBeOff && (await isOff(match.locator))) throw outOfReach(text, 'it is disabled');
  return match;
}

export const findToHover = (page: Page, named: Named): Promise<Match> => findToPoint(page, named, { mayBeOff: true });

export async function findOffering(page: Page, option: string, field: Named): Promise<Match> {
  const offering = await onceInArea(page, field, async (area) => {
    const match = await visibleMatch(area, field.text, toFindDropDowns);
    return match && (await offers(match.locator, option)) ? visibleMatch(area, field.text, toFindDropDowns) : null;
  });
  return offering ?? mustExist(page, field, toFindDropDowns);
}

const headingsFirst: FindMatches = (page, form) => [...(form.whole ? [{ how: 'heading' as const, locator: page.getByRole('heading', { name: form.name, exact: form.exact }) }] : []), ...byName(page, form)];

export async function findToScrollTo(page: Page, text: string): Promise<Match> {
  return (await onceLoaded(page, () => visibleMatch(page, text, [headingsFirst]))) ?? mustExist(page, { text }, [headingsFirst]);
}

async function scrolledTo(page: Page, named: Named, lookIn: FindPlace): ReturnType<typeof visibleText> {
  const { text, row } = named;
  for (const frame of await framesToRead(page, row)) {
    const area = frame === page.mainFrame() ? await areaOf(page, row) : frame;
    if (!area) return null;
    const found = await elementsStyledWith(area, text).then((styled) => whileScrolledTo([area.getByText(inAnySpelling(text)), ...styled], () => visibleText(page, named, lookIn))).catch((error: unknown) => {
      if (frame === page.mainFrame() || pageChanged(error)) throw error;
      return null;
    });
    if (found) return found;
  }
  return null;
}

const textAnywhere = async (page: Page, named: Named, lookIn: FindPlace): ReturnType<typeof visibleText> => (await visibleText(page, named, lookIn)) ?? scrolledTo(page, named, lookIn);

const inRow = ({ text, row }: Named): string => (row === undefined ? `"${text}"` : `"${text}" in the row or card with "${row}"`);

async function whyNotSeen(page: Page, named: Named): Promise<string> {
  if (await visibleText(page, named, partly).catch(() => null)) return 'a part of it is cut off';
  return named.row === undefined ? "it isn't on the page" : `it isn't there, only "${await rowSays(page, GONE)}"`;
}

export async function findText(page: Page, named: Named): Promise<Text> {
  const found = await onceLoaded(page, () => textAnywhere(page, named, forSee));
  if (found) return found;
  await mustBeClearArea(page, named.row);
  throw new Error(`Expected to see ${inRow(named)}, but ${await whyNotSeen(page, named)}.`);
}

interface InState extends Match {
  answer: Answer;
  isChoice: boolean;
}

const mayHaveState: FindMatches = (page, form) => [...fieldsNamed(page, form), ...byName(page, form), ...byTitle(page, form)];

async function answersFor(area: Area, form: NameForm, state: State): Promise<InState[]> {
  const ask = async ({ how, locator }: Omit<Match, 'form'>, answers: (visible: Locator) => Promise<Answer[]>, isChoice = false): Promise<InState[]> => {
    const visible = locator.filter({ visible: true });
    return (await answers(visible)).map((answer, i) => ({ how, form, answer, isChoice, locator: visible.nth(i) }));
  };
  const { whole } = form;
  const dropDowns = state === 'selected' && whole ? [ask({ how: 'combobox', locator: area.locator('select') }, (all) => choicesOf(all, whole), true)] : [];
  return (await Promise.all([...mayHaveState(area, form).map((match) => ask(match, (all) => statesOf(all, state))), ...dropDowns])).flat();
}

async function knownStates(area: Area, text: string, state: State): Promise<InState[]> {
  for (const form of nameForms(text)) {
    const known = (await answersFor(area, form, state)).filter(({ answer }) => answer !== 'unknown');
    if (known.length > 0) return known;
  }
  return [];
}

export async function findInState(page: Page, named: Named, state: State): Promise<InState> {
  let known: InState[] = [];
  const found = await onceInArea(page, named, async (area) => {
    known = await knownStates(area, named.text, state);
    const isClear = state === 'focused' || known.every(({ answer }) => answer === 'yes');
    return (isClear && known.find(({ answer }) => answer === 'yes')) || null;
  });
  if (found) return found;
  if (known.length === 0) {
    await mustExist(page, named, [mayHaveState]);
    throw new Error(`"${named.text}" is on the page, but ${CANNOT_TELL[state]}.`);
  }
  const why = known.some(({ answer }) => answer === 'yes') ? `more than one thing says that, and only a part is ${state}. Say in which row or card it is, like see "${named.text}" ${state} in "Anna"` : `it isn't ${state}`;
  throw new Error(`Expected to see ${inRow(named)} ${state}, but ${why}.`);
}

export const scrollLess = (page: Page): void => void scrollsLess.add(page);

async function scrollToMiddle(locator: Locator, timeout = TIMEOUT): Promise<void> {
  await locator.evaluate((el) => (getComputedStyle(el).display === 'contents' ? el.firstElementChild ?? el.parentElement ?? el : el).scrollIntoView({ behavior: 'smooth', block: 'center' }), undefined, { timeout });
  await locator.page().waitForTimeout(SCROLL_PAUSE);
  await standStill(locator, timeout);
}

async function scrollSmoothlyTo(locator: Locator, timeout = TIMEOUT): Promise<void> {
  const stays = scrollsLess.has(locator.page()) && (await isInView(locator, timeout));
  await (stays ? standStill : scrollToMiddle)(locator, timeout);
}

async function notice(locator: Locator, box: Spot, seen: Seen, timeout: number): Promise<void> {
  for (const near of await surroundingsOf(locator, timeout)) seen(near);
  seen(box);
}

async function showRow(page: Page, { row }: Named, seen: Seen): Promise<void> {
  if (row !== undefined) seen(await ringRow(page, GONE));
}

async function pointAt(page: Page, { locator: target }: Match, seen: Seen, named: Named): Promise<Locator> {
  const timeout = named.row === undefined ? TIMEOUT : GONE;
  cue(page, 'finds');
  await scrollSmoothlyTo(target, timeout);
  const box = await target.boundingBox({ timeout });
  await showRow(page, named, seen);
  if (box) await notice(target, box, seen, timeout);
  if (box) await moveTo(page, box);
  return target;
}

async function actOn(page: Page, named: Named, { findIt = findToPoint, seen, mayBeOff = false }: { findIt?: (page: Page, named: Named) => Promise<Match>; seen: Seen; mayBeOff?: boolean }, act: (target: Locator, press: Press) => Promise<void>): Promise<void> {
  await retryOnNewPage(async (acts) => {
    const target = await pointAt(page, await findIt(page, named), seen, named);
    const press: Press = (by) => patiently(page, async () => {
      acts(false);
      const force = (await clickGoesThrough(target)) && (await target.isEnabled());
      acts(true);
      cue(page);
      await by({ force, timeout: TIMEOUT });
    }).catch(async (error: unknown) => {
      if (!beforeClick(error)) throw error;
      const [cover] = !mayBeOff && (await isOff(target).catch(() => false)) ? ['it is disabled'] : await target.evaluateAll(whyNotClickable, CLICK_RULES).catch(() => []);
      if (typeof cover !== 'string') throw error;
      throw outOfReach(named.text, cover);
    });
    cue(page);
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
  await scrollSmoothlyTo(locator);
  if (!(await (before ? isInSight : isDrawn)(locator))) throw new errors.TimeoutError('hidden');
}

async function showInClip(locator: Locator, seen: Seen, measure: () => Promise<Spot | null>): Promise<void> {
  const inView = await placeInView(locator);
  if (!inView) {
    cue(locator.page(), 'finds');
    await scrollToSeen(locator);
  }
  const now = inView ? await standStill(locator, GONE).then(measure).catch((error: unknown) => {
    if (!isGone(error)) throw error;
    return null;
  }) : await measure();
  const spot = hasSize(now) ? now : inView ?? now;
  if (spot) seen(spot);
}

const showRing = (locator: Locator, seen: Seen): Promise<void> =>
  showInClip(locator, seen, async () => {
    cue(locator.page());
    const ring = await locator.evaluate(ringAround, undefined, { timeout: GONE });
    for (const near of await surroundingsOf(locator, GONE)) if (hasSize(near)) seen(near);
    return ring;
  });

const showFramed = (locator: Locator, seen: Seen): Promise<void> => showInClip(locator, seen, () => {
    cue(locator.page());
    return locator.boundingBox({ timeout: GONE });
  });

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
  throw isGone(error) ? new Error(`Expected to see ${what}, but it was gone again before the clip could show it.`, { cause: error }) : error;
};

async function see(page: Page, named: Named, { state, seen }: Pick<Inputs, 'state' | 'seen'>): Promise<void> {
  const { locator, framed } = state ? { ...(await findInState(page, named, state)), framed: false } : await findText(page, named);
  const show = async (): Promise<void> => {
    await (framed ? showFramed : showRing)(locator, seen);
    await showRow(page, named, seen);
  };
  await show().catch(goneAgain(inRow(named)));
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

type Sight = Place['where'] | 'gone' | 'moving' | 'no row';

async function sightOf(page: Page, named: Named, look = visibleText): Promise<Sight> {
  try {
    if (!(await areaOf(page, named.row))) return 'no row';
    return (await look(page, named, forNotSee))?.where ?? 'gone';
  } catch (error) {
    if (pageChanged(error)) return 'moving';
    throw error;
  }
}

async function onceStill(page: Page, named: Named): Promise<Sight> {
  if (!(await quiet(page, PATIENCE, true))) throw new CouldNotRun(`A request was still waiting for an answer after ${PATIENCE / 1000} seconds, so what is missing says nothing.`);
  const gone = await until(async () => ((await sightOf(page, named)) === 'gone' ? true : null));
  if (!gone) return sightOf(page, named).then((late) => (late === 'gone' ? 'page' : late));
  const changed = await until(async () => {
    const now = await sightOf(page, named);
    return now === 'gone' ? null : now;
  }, STAYS_AWAY);
  return changed ?? sightOf(page, named, textAnywhere);
}

const WHERE_IT_IS: Partial<Record<Sight, string>> = { field: 'a field shows it', 'text area': 'a field shows it', 'no row': 'that row or card kept going away' };

async function sightAtRow(page: Page, named: Named): Promise<Sight> {
  const sight = await onceStill(page, named);
  if (sight !== 'gone' || named.row === undefined) return sight;
  try {
    if (await isInView(markedRow(page), GONE)) return sight;
    await scrollSmoothlyTo(markedRow(page));
  } catch (error) {
    if (pageChanged(error)) return 'moving';
    throw error;
  }
  return onceStill(page, named);
}

async function notSee(page: Page, named: Named, seen: Seen): Promise<void> {
  await page.waitForTimeout(SETTLE_PAUSE);
  const now = await until(async () => {
    const sight = await sightAtRow(page, named).catch(goneAgain(`the row or card with "${named.row}"`));
    return sight === 'moving' ? null : sight;
  });
  if (now === null) throw new CouldNotRun('The app kept opening other pages, so what is missing says nothing.');
  if (now === 'no row') await mustBeClearArea(page, named.row);
  if (now !== 'gone') throw new Error(`Expected not to see ${inRow(named)}, but ${WHERE_IT_IS[now] ?? (named.row === undefined ? 'it is on the page' : 'it is there')}.`);
  await showRow(page, named, seen).catch(goneAgain(`the row or card with "${named.row}"`));
}

interface Inputs {
  first: string;
  second: string;
  row: string | undefined;
  state: State | undefined;
  origin: string;
  seen: Seen;
}

export async function findToType(page: Page, field: Named): Promise<Match> {
  for (const finders of [toFindFields, toFindOnlyFields]) {
    if (!(await onceInArea(page, field, (area) => visibleMatch(area, field.text, finders)))) break;
    const match = await findToPoint(page, field, { finders });
    if (isField(match.how) || !(await pressesButton(match.locator))) return match;
  }
  await mustExist(page, field, [byName]);
  throw new Error(`Expected a field to type in, but "${field.text}" is a button or a link. If it opens a field, click it first, and then type into that field by its own name.`);
}

async function type(page: Page, { first: text, second: field, row, seen }: Inputs): Promise<void> {
  await actOn(page, { text: field, row }, { findIt: findToType, seen }, (target, press) => typeInto(target, text, { field, press }));
}

async function choose(page: Page, { first: option, second: field, row, seen }: Inputs): Promise<void> {
  await retryOnNewPage(async (acts) => {
    const named = { text: field, row };
    const target = await pointAt(page, await findOffering(page, option, named), seen, named);
    acts(true);
    cue(page);
    await patiently(page, () => chooseFrom(target, option, field));
  });
}

const HEADINGS = 'h1, h2, h3, h4, h5, h6, [role=heading], th, [role=columnheader]';

const isUnclear = (count: number, text: string): Error => new Error(`${count} things say "${text}", so it isn't clear which one to drag, or to drag to. Use a text that only one of them has.`);

export interface DragEnd extends End {
  match: Match;
}

export async function findEnd(page: Page, text: string, first?: string): Promise<DragEnd> {
  let rows = 0;
  const found = await onceLoaded(page, async () => {
    const count = await findRows(page, text, first);
    rows = count === 'unclear' ? 0 : count;
    return rows > 1 ? null : visibleMatch(rows === 1 ? onlyInRow(page) : page, text, [headingsFirst]);
  });
  if (rows > 1) throw isUnclear(rows, text);
  const match = found ?? (await mustExist(page, { text }, [headingsFirst]));
  const { name: words, exact } = match.form;
  const alike = rows === 1 ? 1 : await page.getByText(words, { exact }).filter({ visible: true }).count();
  if (alike > 1) throw isUnclear(alike, text);
  const [name, row] = await Promise.all([match.locator.elementHandle({ timeout: GONE }), rows === 1 ? markedRow(page).elementHandle({ timeout: GONE }) : null]);
  if (!name) throw new Error(`"${text}" was gone again before it could be dragged.`);
  return { match, name, row };
}

export const findToDragTo = (page: Page, text: string): Promise<DragEnd> => findEnd(page, text, HEADINGS);

async function takeHold(page: Page, { first, second, seen }: Inputs): Promise<Point | null> {
  const [from, to] = [await findEnd(page, first), await findToDragTo(page, second)];
  const path = await pathBetween(page, from, to, scrollsLess.has(page));
  if (!(await areThere([from, to]))) return null;
  if (!path) throw new Error(`"${first}" and "${second}" don't fit on the screen together, so a visitor can't drag one to the other in one go.`);
  for (const { name, row } of [to, from]) for (const part of [row, name]) {
    const box = await part?.boundingBox();
    if (box) seen(box);
  }
  await moveTo(page, { ...path.from, width: 0, height: 0 });
  return (await areThere([from, to])) ? path.to : null;
}

const drag = (page: Page, inputs: Inputs): Promise<void> => retryOnNewPage(async (acts) => {
  cue(page, 'finds');
  const goal = await until(() => takeHold(page, inputs).catch((error: unknown) => {
    if (isGone(error)) return null;
    throw error;
  }), PATIENCE);
  if (!goal) throw new Error(`The app kept drawing "${inputs.first}" or "${inputs.second}" again before it could be dragged.`);
  acts(true);
  await dragTo(page, goal, () => { cue(page); });
});

type Action = (page: Page, args: Inputs) => Promise<void>;

const ACTIONS: Record<Exclude<Step['verb'], 'wait'>, Action> = {
  'go to': async (page, { first, origin }) => {
    cue(page);
    await open(page, origin, first);
  },
  click: (page, { first: text, row, seen }) => actOn(page, { text, row }, { seen }, (target, press) => press((how) => click(target, how))),
  hover: (page, { first: text, row, seen }) => actOn(page, { text, row }, { findIt: findToHover, seen, mayBeOff: true }, (target, press) => press((how) => target.hover(how))),
  type,
  choose,
  drag,
  press: async (page, { first }) => {
    cue(page);
    await page.keyboard.press(keysOf(first));
  },
  'scroll to': async (page, { first }) => {
    const { locator } = await findToScrollTo(page, first);
    cue(page);
    await scrollToMiddle(locator);
  },
  see: (page, { first: text, row, state, seen }) => see(page, { text, row }, { state, seen }),
  'see picture': (page, { first, seen }) => seePicture(page, first, seen),
  'not see': (page, { first: text, row, seen }) => notSee(page, { text, row }, seen),
};

const lostItsRow = async (page: Page, error: unknown): Promise<boolean> =>
  [error, error instanceof Error ? error.cause : null].some(beforeClick) && (await markedRow(page).count()) === 0;

async function untilRowStays(page: Page, row: string, act: () => Promise<void>): Promise<void> {
  const deadline = Date.now() + PATIENCE;
  for (;;) {
    try {
      return await whileRowIsMarked(page, row, act);
    } catch (error) {
      if (!(await lostItsRow(page, error))) throw error;
      if (Date.now() > deadline) throw new Error(`The app kept drawing the row or card with "${row}" again, so this step couldn't be done in it.`, { cause: error });
    }
  }
}

export async function runStep(page: Page, step: Step, origin: string, seen: Seen = () => undefined): Promise<void> {
  if (step.verb === 'wait') {
    await page.waitForTimeout(step.args[0]);
    return;
  }
  const [first = '', second = ''] = step.args;
  const act = (): Promise<void> => ACTIONS[step.verb](page, { first, second, row: step.row, state: step.state, origin, seen });
  await (step.row === undefined ? act() : untilRowStays(page, step.row, act));
}
