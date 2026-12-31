import { availableParallelism } from 'node:os';
import type { Browser, Page } from 'playwright';
import { parsePage, type AppPage } from '../../format/criteria.ts';
import type { Results } from '../../format/results.ts';
import { changesIn } from './line-diff.ts';
import { withBrowser } from '../browser/launch.ts';
import { looksAlike } from './harmless-differences.ts';
import { coverBoth, movingParts, type Text } from './moving-parts.ts';
import { readPicture, toPng, type Box } from './pixels.ts';
import { comparePictures } from './save-differences.ts';
import { CouldNotRun, firstLine } from '../errors.ts';
import { untilLoaded } from './loading.ts';
import { open, quiet, stayInApp, until, watchRequests } from '../browser/page.ts';
import { takeWholePage } from '../browser/screenshot.ts';
import { takeSharp } from '../browser/sharp.ts';
import type { Look as SharpLook } from '../film/place-scene.ts';
import type { FilmedPage } from '../film/places.ts';
import { wordsOn } from '../film/words-on-page.ts';
import { SHARPNESS } from '../film/screencast.ts';
import type { StateFor } from '../app/setup.ts';
import { contextOptions, within } from '../film/take.ts';
import { steadyLines, readVisibleLines } from '../sight/page-text.ts';

const SHOT_TIMEOUT = 60_000;
const SHARP_TIMEOUT = 15_000;
const QUIET_TIMEOUT = 8000;
const LEAVE_TIMEOUT = 2000;
const MOST_STOPS = 60;
const STOP_PAUSE = 50;
const STILL_FOR = 300;
const MOST = 20;
const MOST_LINES = 200;
const LONGEST_LINE = 1000;

type PageResult = Results['pages'][number];

interface Seen {
  picture: Buffer;
  lines: string[];
  texts: Text[];
  forClip: SharpLook | null;
  status: number;
}

export type Shot = (Seen & { moving: Box[] }) | { problem: string };

export interface Visit {
  origin: string;
  stateFor: StateFor;
}

export function pagesFrom(list: string | null): AppPage[] {
  const lines = (list ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length > MOST) throw new Error(`"pages" has ${lines.length} lines; the most is ${MOST}.`);
  return lines.map(parsePage);
}

function playersLoaded(): true | null {
  const players = [...document.querySelectorAll<HTMLMediaElement>('audio[controls], video[controls]')].filter(({ error, currentSrc }) => !error && currentSrc);
  for (const player of players) if (player.preload !== 'auto') player.preload = 'auto';
  return players.every(({ buffered, duration }) => buffered.length > 0 && buffered.end(buffered.length - 1) >= duration) ? true : null;
}

async function redrawPlayers(): Promise<void> {
  const players = document.querySelectorAll<HTMLMediaElement>('audio[controls], video[controls]');
  for (const controls of [false, true]) {
    for (const player of players) player.controls = controls;
    await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
  }
}

async function scrollThrough([stops, pause]: readonly [number, number]): Promise<void> {
  const root = document.scrollingElement ?? document.documentElement;
  const [height, window] = [root.scrollHeight, root.clientHeight];
  for (let top = window; top < height; top += Math.max(window, height / stops)) {
    root.scrollTo({ top, behavior: 'instant' });
    await new Promise((resolve) => { setTimeout(resolve, pause); });
  }
  root.scrollTo({ top: 0, behavior: 'instant' });
}

function boxesOfText(): Text[] {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const boxes: Text[] = [];
  while (walker.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    for (const { left, top, right, bottom, width, height } of range.getClientRects()) {
      if (width * height > 0) boxes.push({ text: range.toString(), left: left + scrollX, top: top + scrollY, right: right + scrollX, bottom: bottom + scrollY });
    }
  }
  return boxes;
}

async function onceStill(tab: Page): Promise<Buffer> {
  let last = await takeWholePage(tab);
  await until(async () => {
    await tab.waitForTimeout(STILL_FOR);
    const now = await takeWholePage(tab);
    const isStill = now.equals(last);
    last = now;
    return isStill ? true : null;
  });
  return last;
}

async function sharpLook(tab: Page): Promise<SharpLook | null> {
  const look = async (): Promise<SharpLook> => ({ words: await wordsOn(tab), sharp: await takeSharp(tab, SHARPNESS) });
  return within(look(), SHARP_TIMEOUT).catch((error: unknown) => {
    console.error(`There is no sharp picture for a clip: ${firstLine(error)}`);
    return null;
  });
}

async function photograph(tab: Page, sharp: boolean): Promise<Omit<Seen, 'status'>> {
  await untilLoaded(tab, async () => {
    await tab.evaluate(scrollThrough, [MOST_STOPS, STOP_PAUSE] as const);
    await quiet(tab, QUIET_TIMEOUT);
  });
  await until(() => tab.evaluate(playersLoaded));
  await tab.evaluate(redrawPlayers);
  const picture = await onceStill(tab);
  return { picture, lines: await readVisibleLines(tab), texts: await tab.evaluate(boxesOfText), forClip: sharp ? await sharpLook(tab) : null };
}

type Look = Visit & { mayMove: boolean };

async function shoot(browser: Browser, page: AppPage, { origin, stateFor, sharp }: Visit & { sharp: boolean }): Promise<Seen> {
  const storageState = await stateFor(page.options);
  const context = await browser.newContext({ ...contextOptions(page.options), reducedMotion: 'reduce', ...(storageState ? { storageState } : {}) });
  try {
    const tab = await context.newPage();
    watchRequests(tab);
    const address = page.path ?? '/';
    const status = await open(tab, origin, address);
    const seen = await photograph(tab, sharp).catch((error: unknown) => ({ error }));
    await quiet(tab, LEAVE_TIMEOUT);
    stayInApp(tab, origin, address);
    if ('error' in seen) throw seen.error;
    return { ...seen, status };
  } finally {
    await context.close();
  }
}

const sameLines = (a: Pick<Seen, 'lines'>, b: Pick<Seen, 'lines'>): boolean => a.lines.join('\n') === b.lines.join('\n');

const DIFFERENT = 'It looks different on every visit, so it could not be compared.';
const MOVES = 'A part of it looks different on every visit, so that part was not compared.';

async function movingBetween(shot: Seen, again: Seen): Promise<Box[] | null> {
  if (shot.picture.equals(again.picture)) return [];
  const [before, after] = [await readPicture(shot.picture), await readPicture(again.picture)];
  return looksAlike({ before, after }) ? [] : movingParts(before, after, [...shot.texts, ...again.texts]);
}

async function shootTwice(browser: Browser, page: AppPage, visit: Look): Promise<Shot> {
  if (page.error !== null) return { problem: page.error };
  try {
    const shot = await within(shoot(browser, page, { ...visit, sharp: !visit.mayMove }), SHOT_TIMEOUT + SHARP_TIMEOUT);
    const again = await within(shoot(browser, page, { ...visit, sharp: false }), SHOT_TIMEOUT);
    const moving = await movingBetween(shot, again);
    if (moving === null || (moving.length > 0 && !visit.mayMove)) return { problem: DIFFERENT };
    return { ...shot, moving, lines: steadyLines(shot.lines, again.lines) };
  } catch (error) {
    return { problem: error instanceof CouldNotRun ? error.message : `Couldn't open it: ${firstLine(error)}` };
  }
}

async function sideBySide(pages: AppPage[], shootOne: (page: AppPage) => Promise<Shot>): Promise<Shot[]> {
  const shots: Shot[] = [];
  const waiting = pages.entries();
  const worker = async (): Promise<void> => {
    for (const [i, page] of waiting) shots[i] = await shootOne(page);
  };
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), pages.length) }, worker));
  return shots;
}

export async function shootPages(pages: AppPage[], visit: Visit): Promise<Shot[]> {
  if (pages.length === 0) return [];
  return withBrowser(async (browser) => {
    const shots = await sideBySide(pages, (page) => shootTwice(browser, page, { ...visit, mayMove: false }));
    const settled: Shot[] = [];
    for (const [i, shot] of shots.entries()) {
      const page = pages[i];
      settled.push(page && 'problem' in shot && shot.problem === DIFFERENT ? await shootTwice(browser, page, { ...visit, mayMove: true }) : shot);
    }
    return settled;
  }).catch((error: unknown) => pages.map(() => ({ problem: firstLine(error) })));
}

const changedLines = (kind: 'removed' | 'added', lines: string[]) => lines.map((text) => ({ kind, text: text.slice(0, LONGEST_LINE) }));

function changedWords(before: string[], after: string[]): PageResult['words'] {
  const words = changesIn(before, after).flatMap((change, i) => [
    ...(i > 0 ? [{ kind: 'gap' as const, text: '' }] : []),
    ...changedLines('removed', before.slice(change.before.from, change.before.to)),
    ...changedLines('added', after.slice(change.after.from, change.after.to)),
  ]);
  return words.length > MOST_LINES ? [] : words;
}

type Moving = Pick<Seen, 'picture' | 'texts'> & { moving: Box[] };

async function withoutMoving({ before, after }: Record<'before' | 'after', Moving>): Promise<Record<'before' | 'after', Buffer>> {
  const covered = coverBoth({ before: { ...before, picture: await readPicture(before.picture) }, after: { ...after, picture: await readPicture(after.picture) } });
  return { before: await toPng(covered.before), after: await toPng(covered.after) };
}

const isAlike = async ({ before, after }: Record<'before' | 'after', Buffer>): Promise<boolean> =>
  before.equals(after) || looksAlike({ before: await readPicture(before), after: await readPicture(after) });

const pointingAtGrey = (reason: string | null): string | null => reason && `${reason} It is grey in the pictures.`;

export interface Compared {
  page: PageResult;
  film: FilmedPage | null;
}

function problemOf(before: Shot, after: Shot): string | null {
  if ('problem' in before) return before.problem;
  if ('problem' in after) return after.problem;
  return before.status >= 400 && after.status >= 400 ? `It answered ${after.status}, before and after.` : null;
}

const widthOf = (png: Buffer): number => png.readUInt32BE(16);

function filmedPage(page: Pick<FilmedPage, 'name' | 'places'>, before: Seen, after: Seen): FilmedPage | null {
  if (!before.forClip || !after.forClip || widthOf(before.picture) !== widthOf(after.picture)) return null;
  return { ...page, before: before.forClip, after: after.forClip };
}

async function comparePage(n: number, page: AppPage, { before, after, out }: { before: Shot; after: Shot; out: string }): Promise<Compared> {
  const { path: address, options } = page;
  const result = { path: address ?? '?', options, before: null, after: null, spots: [], moreSpots: 0, words: [] };
  if ('problem' in before || 'problem' in after || problemOf(before, after) !== null) return { page: { ...result, look: 'unchecked', reason: problemOf(before, after) }, film: null };
  const moves = before.moving.length + after.moving.length > 0;
  const reason = moves ? MOVES : null;
  const pictures = moves ? await withoutMoving({ before, after }) : { before: before.picture, after: after.picture };
  if (sameLines(before, after) && (await isAlike(pictures))) return { page: { ...result, look: 'same', reason }, film: null };
  const { comparison, places } = await comparePictures(`page-${n}`, pictures, out);
  const different = { ...result, ...comparison, reason: pointingAtGrey(reason), words: changedWords(before.lines, after.lines) };
  return { page: different, film: moves ? null : filmedPage({ name: `page-${n}`, places }, before, after) };
}

const samePicture = (a: Shot | undefined, b: Shot | undefined): boolean =>
  a !== undefined && b !== undefined && 'picture' in a && 'picture' in b && a.picture.equals(b.picture) && sameLines(a, b);

export async function comparePages(pages: AppPage[], shots: Record<'before' | 'after', Shot[]>, out: string): Promise<Compared[]> {
  const compared: Compared[] = [];
  const missing: Shot = { problem: 'It was not opened.' };
  for (const [i, page] of pages.entries()) {
    const twin = pages.findIndex((other, j) => j < i && other.path === page.path && samePicture(shots.before[j], shots.before[i]) && samePicture(shots.after[j], shots.after[i]));
    const { page: result, film } = compared[twin] ?? await comparePage(i + 1, page, { before: shots.before[i] ?? missing, after: shots.after[i] ?? missing, out });
    compared.push({ page: { ...result, options: page.options }, film });
  }
  return compared;
}
