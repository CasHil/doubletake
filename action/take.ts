import fs from 'node:fs/promises';
import path from 'node:path';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from 'playwright';
import type { Criterion, PageOptions, Step } from '../format/criteria.ts';
import type { Take } from '../format/results.ts';
import { withBrowser } from './browser.ts';
import { startCaptions, type Captions } from './captions.ts';
import { endsEmpty, makeClip } from './clip.ts';
import { CouldNotRun, firstLine } from './errors.ts';
import { closeUpOf, newLook, type Look, type ScrolledTo, type Spot } from './focus.ts';
import { showCursor } from './overlay.ts';
import { open } from './page.ts';
import { runStep } from './steps.ts';

const DESKTOP = { width: 1280, height: 800 };
export const PHONE = { width: 390, height: 844 };
const STEP_PAUSE = 500;
const END_PAUSE = 1000;
const LEAD_IN = 0.2;
const TAKE_TIMEOUT = 120_000;

export type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

export interface Scene {
  origin: string;
  storageState: StorageState | null;
  clip: string;
  timeout?: number;
  look?: Look;
}

type Outcome = Pick<Take, 'held' | 'error'>;

export const notPlayed = (error: string): Take => ({ clip: null, held: null, error });

const viewportOf = (options: PageOptions): { width: number; height: number } => (options.phone ? PHONE : DESKTOP);

export function contextOptions(options: PageOptions): BrowserContextOptions {
  const phone = options.phone === true;
  return {
    viewport: viewportOf(options),
    isMobile: phone,
    hasTouch: phone,
    colorScheme: options.dark ? 'dark' : 'light',
    permissions: ['clipboard-read', 'clipboard-write'],
    ...(options.locale ? { locale: options.locale } : {}),
  };
}

function watch(page: Page): () => string | null {
  let crashed = false;
  let status = 0;
  page.on('crash', () => { crashed = true; });
  page.on('response', (response) => {
    if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) status = response.status();
  });
  return () => {
    if (crashed || page.isClosed()) return 'The browser page crashed or closed.';
    if (page.url().startsWith('chrome-error:')) return 'The app stopped answering.';
    return status >= 500 ? `The app answered ${status}.` : null;
  };
}

const spoken = (step: Step): string => step.source.replace(/^(when|then|and)\s+/i, '').replace(/^./, (first) => first.toUpperCase());

function explain(step: Step, error: unknown): string {
  const reason = firstLine(error);
  return /^(Expected|Nothing on)/.test(reason) ? reason : `${spoken(step)}: ${reason}`;
}

type Stage = Required<Pick<Scene, 'origin' | 'look'>>;

async function playSteps(page: Page, criterion: Criterion, { origin, look }: Stage, captions: Captions): Promise<Outcome> {
  const trouble = watch(page);
  for (const step of criterion.steps) {
    captions.say(spoken(step), 'step');
    await showCursor(page);
    try {
      await runStep(page, step, origin, (spot) => look.spots.push(spot));
    } catch (error) {
      const lost = error instanceof CouldNotRun ? error.message : trouble();
      return lost === null ? { held: false, error: explain(step, error) } : { held: null, error: lost };
    }
    await page.waitForTimeout(STEP_PAUSE).catch(() => undefined);
  }
  const lost = trouble();
  return lost === null ? { held: true, error: null } : { held: null, error: lost };
}

const endsInView = (steps: Step[]): boolean => (steps.at(-1)?.verb.startsWith('see') ?? false) && !steps.some(({ verb }) => verb === 'not see');

function scrollAll(to: ScrolledTo[] | null): ScrolledTo[] {
  const inside = [...document.body.querySelectorAll('*')].filter((node) => (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth) && /auto|scroll/.test(getComputedStyle(node).overflow));
  const all = [document.scrollingElement ?? document.documentElement, ...inside];
  if (to) for (const [i, node] of all.entries()) node.scrollTo({ ...to[i], behavior: 'instant' });
  return all.map(({ scrollTop, scrollLeft }) => ({ top: scrollTop, left: scrollLeft }));
}

async function samePlace(page: Page, { held }: Outcome, look: Look): Promise<void> {
  if (held) look.scrolled = await page.evaluate(scrollAll, null);
  else if (held === false && look.scrolled) look.whole ||= (await page.evaluate(scrollAll, look.scrolled)).length !== look.scrolled.length;
}

async function perform(page: Page, criterion: Criterion, stage: Stage, captions: Captions): Promise<Outcome> {
  const outcome = await playSteps(page, criterion, stage, captions);
  await samePlace(page, outcome, stage.look).catch(() => undefined);
  if (outcome.held) captions.say(`✓ ${criterion.title}`, 'holds');
  else captions.say(`✗ ${outcome.error ?? criterion.title}`, 'fails');
  await page.waitForTimeout(END_PAUSE).catch(() => undefined);
  return outcome;
}

async function viewOf(video: string, { held }: Outcome, look: Look, viewport: { width: number; height: number }): Promise<Spot> {
  const whole = { x: 0, y: 0, ...viewport };
  if (held === false && look.scrolled === null) look.whole = true;
  if (look.whole) return whole;
  const close = closeUpOf(look.spots, whole);
  return held === false && await endsEmpty(video, close) ? whole : close;
}

async function film(browser: Browser, criterion: Criterion, scene: Scene, videoDir: string): Promise<Take> {
  const viewport = viewportOf(criterion.options);
  const context = await browser.newContext({
    ...contextOptions(criterion.options),
    ...(scene.storageState ? { storageState: scene.storageState } : {}),
    recordVideo: { dir: videoDir, size: viewport },
  });
  const opened = Date.now();
  const page = await context.newPage();
  await open(page, scene.origin, criterion.path ?? '/');
  const start = Math.max(0, (Date.now() - opened) / 1000 - LEAD_IN);
  await page.waitForTimeout(STEP_PAUSE);
  const captions = startCaptions(opened + start * 1000);
  const look = scene.look ?? newLook();
  look.whole ||= !endsInView(criterion.steps);
  const outcome = await perform(page, criterion, { origin: scene.origin, look }, captions);
  await context.close();
  if (outcome.held === null) return { ...outcome, clip: null };
  const video = (await page.video()?.path()) ?? '';
  const view = await viewOf(video, outcome, look, viewport);
  const bar = await captions.draw(browser, view.width, videoDir);
  await makeClip({ video, start, view, bar }, scene.clip);
  return { ...outcome, clip: path.basename(scene.clip) };
}

export async function within<T>(work: Promise<T>, timeout: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => { reject(new CouldNotRun(`The page froze or the take ran over ${timeout / 1000} seconds.`)); }, timeout);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

export async function recordTake(criterion: Criterion, scene: Scene): Promise<Take> {
  if (criterion.error !== null) return notPlayed(criterion.error);
  const videoDir = await fs.mkdtemp(path.join(path.dirname(scene.clip), '.video-'));
  try {
    return await withBrowser((browser) => within(film(browser, criterion, scene, videoDir), scene.timeout ?? TAKE_TIMEOUT));
  } catch (error) {
    return notPlayed(error instanceof CouldNotRun ? error.message : `Couldn't play it: ${firstLine(error)}`);
  } finally {
    await fs.rm(videoDir, { recursive: true, force: true });
  }
}
