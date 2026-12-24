import fs from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import type { Browser } from 'playwright';
import { parsePage, type AppPage } from '../format/criteria.ts';
import type { Results } from '../format/results.ts';
import { changesIn } from './align.ts';
import { withBrowser } from './browser.ts';
import { CouldNotRun, firstLine, messageOf } from './errors.ts';
import { open, until } from './page.ts';
import { readPicture, toPng, type Picture } from './picture.ts';
import { takePicture } from './screenshot.ts';
import type { StateFor } from './setup.ts';
import { spotsIn } from './spots.ts';
import { contextOptions, within } from './take.ts';

const SHOT_TIMEOUT = 60_000;
const MOST = 20;
const MOST_SPOTS = 12;
const MOST_LINES = 200;
const LONGEST_LINE = 1000;

type PageResult = Results['pages'][number];

export type Shot = { picture: Buffer; lines: string[] } | { problem: string };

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

const linesOf = (text: string): string[] => text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);

async function shoot(browser: Browser, page: AppPage, { origin, stateFor }: Visit): Promise<{ picture: Buffer; lines: string[] }> {
  const storageState = await stateFor(page.options);
  const context = await browser.newContext({ ...contextOptions(page.options), reducedMotion: 'reduce', ...(storageState ? { storageState } : {}) });
  try {
    const tab = await context.newPage();
    await open(tab, origin, page.path ?? '/');
    await until(() => tab.evaluate(playersLoaded));
    await tab.evaluate(redrawPlayers);
    const lines = linesOf(await tab.evaluate(() => document.body?.innerText ?? ''));
    return { picture: await takePicture(tab, { fullPage: true, animations: 'disabled' }), lines };
  } finally {
    await context.close();
  }
}

const DIFFERENT = 'It looks different on every visit, so it could not be compared.';

async function shootTwice(browser: Browser, page: AppPage, visit: Visit): Promise<Shot> {
  if (page.error !== null) return { problem: page.error };
  try {
    const shot = await within(shoot(browser, page, visit), SHOT_TIMEOUT);
    const again = await within(shoot(browser, page, visit), SHOT_TIMEOUT);
    return shot.picture.equals(again.picture) ? shot : { problem: DIFFERENT };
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

const said = (kind: 'removed' | 'added', lines: string[]) => lines.map((text) => ({ kind, text: text.slice(0, LONGEST_LINE) }));

function changedWords(before: string[], after: string[]): PageResult['words'] {
  const words = changesIn(before, after).flatMap((change, i) => [
    ...(i > 0 ? [{ kind: 'gap' as const, text: '' }] : []),
    ...said('removed', before.slice(change.before.from, change.before.to)),
    ...said('added', after.slice(change.after.from, change.after.to)),
  ]);
  return words.length > MOST_LINES ? [] : words;
}

async function saveSpots(n: number, pictures: Record<'before' | 'after', Buffer>, out: string): Promise<Pick<PageResult, 'spots' | 'moreSpots'>> {
  const [before, after] = await Promise.all([readPicture(pictures.before), readPicture(pictures.after)]);
  const found = spotsIn({ before, after });
  const save = async (name: string, picture: Picture): Promise<string> => {
    await fs.writeFile(path.join(out, name), await toPng(picture));
    return name;
  };
  const spots = await Promise.all(found.slice(0, MOST_SPOTS).map(async (spot, i) => ({
    before: await save(`page-${n}-spot-${i + 1}-before.png`, spot.before),
    after: await save(`page-${n}-spot-${i + 1}-after.png`, spot.after),
  })));
  return { spots, moreSpots: found.length - spots.length };
}

async function comparePage(n: number, page: AppPage, { before, after, out }: { before: Shot; after: Shot; out: string }): Promise<PageResult> {
  const { path: address, options } = page;
  const result = { path: address ?? '?', options, before: null, after: null, spots: [], moreSpots: 0, words: [] };
  if ('problem' in before) return { ...result, look: 'unchecked', reason: before.problem };
  if ('problem' in after) return { ...result, look: 'unchecked', reason: after.problem };
  if (before.picture.equals(after.picture)) return { ...result, look: 'same', reason: null };
  const names = { before: `page-${n}-before.png`, after: `page-${n}-after.png` };
  await fs.writeFile(path.join(out, names.before), before.picture);
  await fs.writeFile(path.join(out, names.after), after.picture);
  const spots = await saveSpots(n, { before: before.picture, after: after.picture }, out).catch((error: unknown) => {
    console.error(`The changed places of ${page.path} couldn't be cut out: ${messageOf(error)}`);
    return {};
  });
  return { ...result, ...names, ...spots, words: changedWords(before.lines, after.lines), look: 'different', reason: null };
}

const samePicture = (a: Shot | undefined, b: Shot | undefined): boolean =>
  a !== undefined && b !== undefined && 'picture' in a && 'picture' in b && a.picture.equals(b.picture);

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
