import fs from 'node:fs/promises';
import path from 'node:path';
import type { Browser } from 'playwright';
import { parsePage, type AppPage } from '../format/criteria.ts';
import type { Results } from '../format/results.ts';
import { withBrowser } from './browser.ts';
import { CouldNotRun, firstLine } from './errors.ts';
import { open, until } from './page.ts';
import type { StateFor } from './setup.ts';
import { contextOptions, within } from './take.ts';

const SHOT_TIMEOUT = 60_000;
const MOST = 20;

type PageResult = Results['pages'][number];

export type Shot = { picture: Buffer } | { problem: string };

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

async function shoot(browser: Browser, page: AppPage, { origin, stateFor }: Visit): Promise<Buffer> {
  const storageState = await stateFor(page.options);
  const context = await browser.newContext({ ...contextOptions(page.options), reducedMotion: 'reduce', ...(storageState ? { storageState } : {}) });
  try {
    const tab = await context.newPage();
    await open(tab, origin, page.path ?? '/');
    await until(() => tab.evaluate(playersLoaded));
    await tab.evaluate(redrawPlayers);
    return await tab.screenshot({ fullPage: true, animations: 'disabled' });
  } finally {
    await context.close();
  }
}

async function shootTwice(browser: Browser, page: AppPage, visit: Visit): Promise<Shot> {
  if (page.error !== null) return { problem: page.error };
  try {
    const picture = await within(shoot(browser, page, visit), SHOT_TIMEOUT);
    const again = await within(shoot(browser, page, visit), SHOT_TIMEOUT);
    return picture.equals(again) ? { picture } : { problem: 'It looks different on every visit, so it could not be compared.' };
  } catch (error) {
    return { problem: error instanceof CouldNotRun ? error.message : `Couldn't open it: ${firstLine(error)}` };
  }
}

export async function shootPages(pages: AppPage[], visit: Visit): Promise<Shot[]> {
  if (pages.length === 0) return [];
  return withBrowser(async (browser) => {
    const shots: Shot[] = [];
    for (const page of pages) shots.push(await shootTwice(browser, page, visit));
    return shots;
  }).catch((error: unknown) => pages.map(() => ({ problem: firstLine(error) })));
}

export async function comparePage(n: number, page: AppPage, { before, after, out }: { before: Shot; after: Shot; out: string }): Promise<PageResult> {
  const { path: address, options } = page;
  const result = { path: address ?? '?', options, before: null, after: null };
  if ('problem' in before) return { ...result, look: 'unchecked', reason: before.problem };
  if ('problem' in after) return { ...result, look: 'unchecked', reason: after.problem };
  if (before.picture.equals(after.picture)) return { ...result, look: 'same', reason: null };
  const names = { before: `page-${n}-before.png`, after: `page-${n}-after.png` };
  await fs.writeFile(path.join(out, names.before), before.picture);
  await fs.writeFile(path.join(out, names.after), after.picture);
  return { ...result, ...names, look: 'different', reason: null };
}
