import { availableParallelism } from 'node:os';
import type { Browser, Page } from 'playwright';
import { parsePage, type AppPage } from '../../format/criteria.ts';
import type { Results } from '../../format/results.ts';
import { changesIn } from './line-diff.ts';
import { withBrowser } from '../browser/launch.ts';
import { looksAlike } from './harmless-differences.ts';
import { readPicture } from './pixels.ts';
import { comparePictures } from './save-differences.ts';
import { CouldNotRun, firstLine } from '../errors.ts';
import { untilLoaded } from './loading.ts';
import { open, quiet, stayInApp, until, watchRequests } from '../browser/page.ts';
import { takeWholePage } from '../browser/screenshot.ts';
import type { StateFor } from '../app/setup.ts';
import { contextOptions, within } from '../film/take.ts';
import { steadyLines, readVisibleLines } from '../sight/page-text.ts';

const SHOT_TIMEOUT = 60_000;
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
  status: number;
}

export type Shot = Seen | { problem: string };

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

async function photograph(tab: Page): Promise<Pick<Seen, 'picture' | 'lines'>> {
  await untilLoaded(tab, async () => {
    await tab.evaluate(scrollThrough, [MOST_STOPS, STOP_PAUSE] as const);
    await quiet(tab, QUIET_TIMEOUT);
  });
  await until(() => tab.evaluate(playersLoaded));
  await tab.evaluate(redrawPlayers);
  const picture = await onceStill(tab);
  return { picture, lines: await readVisibleLines(tab) };
}

async function shoot(browser: Browser, page: AppPage, { origin, stateFor }: Visit): Promise<Seen> {
  const storageState = await stateFor(page.options);
  const context = await browser.newContext({ ...contextOptions(page.options), reducedMotion: 'reduce', ...(storageState ? { storageState } : {}) });
  try {
    const tab = await context.newPage();
    watchRequests(tab);
    const address = page.path ?? '/';
    const status = await open(tab, origin, address);
    const seen = await photograph(tab).catch((error: unknown) => ({ error }));
    await quiet(tab, LEAVE_TIMEOUT);
    stayInApp(tab, origin, address);
    if ('error' in seen) throw seen.error;
    return { ...seen, status };
  } finally {
    await context.close();
  }
}

const sameLines = (a: Seen, b: Seen): boolean => a.lines.join('\n') === b.lines.join('\n');

const isAlike = async (one: Buffer, other: Buffer): Promise<boolean> => one.equals(other) || looksAlike({ before: await readPicture(one), after: await readPicture(other) });

const DIFFERENT = 'It looks different on every visit, so it could not be compared.';

async function shootTwice(browser: Browser, page: AppPage, visit: Visit): Promise<Shot> {
  if (page.error !== null) return { problem: page.error };
  try {
    const shot = await within(shoot(browser, page, visit), SHOT_TIMEOUT);
    const again = await within(shoot(browser, page, visit), SHOT_TIMEOUT);
    return (await isAlike(shot.picture, again.picture)) ? { ...shot, lines: steadyLines(shot.lines, again.lines) } : { problem: DIFFERENT };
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
    const shots = await sideBySide(pages, (page) => shootTwice(browser, page, visit));
    const settled: Shot[] = [];
    for (const [i, shot] of shots.entries()) {
      const page = pages[i];
      settled.push(page && 'problem' in shot && shot.problem === DIFFERENT ? await shootTwice(browser, page, visit) : shot);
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

async function comparePage(n: number, page: AppPage, { before, after, out }: { before: Shot; after: Shot; out: string }): Promise<PageResult> {
  const { path: address, options } = page;
  const result = { path: address ?? '?', options, before: null, after: null, spots: [], moreSpots: 0, words: [] };
  if ('problem' in before) return { ...result, look: 'unchecked', reason: before.problem };
  if ('problem' in after) return { ...result, look: 'unchecked', reason: after.problem };
  if (before.status >= 400 && after.status >= 400) return { ...result, look: 'unchecked', reason: `It answered ${after.status}, before and after.` };
  if (sameLines(before, after) && (await isAlike(before.picture, after.picture))) return { ...result, look: 'same', reason: null };
  const cut = await comparePictures(`page-${n}`, { before: before.picture, after: after.picture }, out);
  return { ...result, ...cut, words: changedWords(before.lines, after.lines) };
}

const samePicture = (a: Shot | undefined, b: Shot | undefined): boolean =>
  a !== undefined && b !== undefined && 'picture' in a && 'picture' in b && a.picture.equals(b.picture) && sameLines(a, b);

export async function comparePages(pages: AppPage[], shots: Record<'before' | 'after', Shot[]>, out: string): Promise<PageResult[]> {
  const compared: PageResult[] = [];
  const missing: Shot = { problem: 'It was not opened.' };
  for (const [i, page] of pages.entries()) {
    const twin = pages.findIndex((other, j) => j < i && other.path === page.path && samePicture(shots.before[j], shots.before[i]) && samePicture(shots.after[j], shots.after[i]));
    const result = compared[twin] ?? await comparePage(i + 1, page, { before: shots.before[i] ?? missing, after: shots.after[i] ?? missing, out });
    compared.push({ ...result, options: page.options });
  }
  return compared;
}
