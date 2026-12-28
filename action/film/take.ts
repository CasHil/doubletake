import fs from 'node:fs/promises';
import path from 'node:path';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from 'playwright';
import { KEYWORD, type Criterion, type PageOptions, type Step } from '../../format/criteria.ts';
import type { Take } from '../../format/results.ts';
import { withBrowser } from '../browser/launch.ts';
import { startCaptions, type Captions } from './captions.ts';
import { barOf, isEmpty, makeClip } from './clip.ts';
import { takeEnd, type End } from '../compare/end-pictures.ts';
import { CouldNotRun, firstLine } from '../errors.ts';
import { SHARP, SHARPNESS, startFilm, type Shot } from './screencast.ts';
import { closeUpOf, newFraming, type Framing, type ScrolledTo, type Spot } from './close-up.ts';
import { showCursor } from './overlay.ts';
import { otherSite, open, sayOk, watchRequests } from '../browser/page.ts';
import { removeFolder } from '../remove.ts';
import { runStep } from '../steps/steps.ts';

const DESKTOP = { width: 1280, height: 800 };
export const PHONE = { width: 390, height: 844 };
const STEP_PAUSE = 500;
const END_PAUSE = 1000;
const TAKE_TIMEOUT = 120_000;

export type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

export interface Scene {
  origin: string;
  storageState: StorageState | null;
  clip: string;
  timeout?: number;
  look?: Framing;
  atEnd?: (end: End) => void;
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

interface Watched {
  lost: () => string | null;
  refused: () => string;
  silent: () => string | null;
  saw: () => void;
  missed: () => void;
  unseen: () => string | null;
}

const NO_ANSWER = /ERR_(CONNECTION_(REFUSED|RESET|CLOSED)|EMPTY_RESPONSE)/;

function watch(page: Page, origin: string): Watched {
  let crashed = false;
  let status = 0;
  let address = '';
  let seen = false;
  let holds = false;
  let forgotten: string | null = null;
  let silent: string | null = null;
  page.on('crash', () => { crashed = true; });
  page.on('response', (response) => {
    if (!response.request().isNavigationRequest() || response.frame() !== page.mainFrame()) return;
    if (status >= 400 && holds && !seen) forgotten ??= `${address} answered ${status}, and no step sees anything on that page.`;
    seen = false;
    holds = false;
    status = response.status();
    address = new URL(response.url()).pathname;
  });
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    if (url.origin === new URL(origin).origin && NO_ANSWER.test(request.failure()?.errorText ?? '')) silent = `The app stopped answering at ${url.pathname}.`;
  });
  return {
    lost: () => {
      if (crashed || page.isClosed()) return 'The browser page crashed or closed.';
      if (page.url().startsWith('chrome-error:')) return 'The app stopped answering.';
      return status >= 500 ? `The app answered ${status}.` : null;
    },
    refused: () => (status >= 400 ? ` ${address} answered ${status}.` : ''),
    silent: () => silent,
    saw: () => { seen = true; },
    missed: () => {
      holds = true;
      const elsewhere = otherSite(page, origin);
      const reason = silent ?? (elsewhere === null ? null : `The page went to ${elsewhere}, which isn't the app, so what is missing there says nothing.`);
      if (reason !== null) throw new CouldNotRun(reason);
    },
    unseen: () => forgotten ?? (seen || status < 400 ? null : `${address} answered ${status}, and no step sees anything on that page.`),
  };
}

export const spoken = (step: Step): string => step.source.trim().replace(KEYWORD, '').replace(/^./u, (first) => first.toUpperCase());

const UNSEEN = /^Expected (?:not )?to see (a picture named )?(".*"), but (.*?)\.?$/s;

export function shortly(reason: string): string {
  const [, picture, name = '', what = ''] = UNSEEN.exec(reason) ?? [];
  if (name === '') return reason;
  const said = what.startsWith('it ') && picture !== undefined ? `the picture ${name}` : name;
  return what.replace(/\bit\b/, () => said).replace(/^\p{L}/u, (first) => first.toUpperCase());
}

function explain(step: Step, error: unknown): string {
  const reason = firstLine(error);
  return /^(Expected|Nothing on)/.test(reason) ? reason : `${spoken(step)}: ${reason}`;
}

function failed(step: Step, error: unknown, watched: Watched): Outcome {
  const lost = error instanceof CouldNotRun ? error.message : watched.lost() ?? watched.silent();
  return lost === null ? { held: false, error: `${explain(step, error)}${watched.refused()}` } : { held: null, error: lost };
}

type Stage = Required<Pick<Scene, 'origin' | 'look'>> & { watched: Watched };

async function playSteps(page: Page, criterion: Criterion, { origin, look, watched }: Stage, captions: Captions): Promise<Outcome> {
  for (const step of criterion.steps) {
    captions.say(spoken(step), 'step');
    await showCursor(page);
    try {
      await runStep(page, step, origin, (spot) => look.spots.push(spot));
      if (step.verb === 'not see') watched.missed();
      else if (step.verb.startsWith('see')) watched.saw();
    } catch (error) {
      return failed(step, error, watched);
    }
    await page.waitForTimeout(STEP_PAUSE).catch(() => undefined);
  }
  const lost = watched.lost() ?? watched.unseen();
  return lost === null ? { held: true, error: null } : { held: null, error: lost };
}

const endsInView = (steps: Step[]): boolean => (steps.at(-1)?.verb.startsWith('see') ?? false) && !steps.some(({ verb }) => verb === 'not see');

function scrollAll(to: ScrolledTo[] | null): ScrolledTo[] {
  const inside = [...document.body.querySelectorAll('*')].filter((node) => (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth) && /auto|scroll/.test(getComputedStyle(node).overflow));
  const all = [document.scrollingElement ?? document.documentElement, ...inside];
  if (to) for (const [i, node] of all.entries()) node.scrollTo({ ...to[i], behavior: 'instant' });
  return all.map(({ scrollTop, scrollLeft }) => ({ top: scrollTop, left: scrollLeft }));
}

async function samePlace(page: Page, { held }: Outcome, look: Framing): Promise<void> {
  if (held) look.scrolled = await page.evaluate(scrollAll, null);
  else if (held === false && look.scrolled) look.whole ||= (await page.evaluate(scrollAll, look.scrolled)).length !== look.scrolled.length;
}

async function perform(page: Page, criterion: Criterion, stage: Stage & { answered: Answers }, captions: Captions): Promise<Outcome> {
  const outcome = await playSteps(page, criterion, stage, captions);
  await samePlace(page, outcome, stage.look).catch(() => undefined);
  if (outcome.held) captions.say(criterion.title, 'holds');
  else captions.say(stage.watched.refused().trim() || shortly(outcome.error ?? criterion.title), 'fails');
  stage.answered.done();
  await page.waitForTimeout(END_PAUSE).catch(() => undefined);
  return outcome;
}

async function viewOf(last: Shot | undefined, { held }: Outcome, look: Framing, viewport: { width: number; height: number }): Promise<Spot> {
  const whole = { x: 0, y: 0, ...viewport };
  if (held === false && look.scrolled === null) look.whole = true;
  if (look.whole) return whole;
  const close = closeUpOf(look.spots, whole);
  return held === false && await isEmpty(last, close) ? whole : close;
}

interface Answers {
  filming: () => Promise<void>;
  done: () => void;
}

function answersOk(page: Page, captions: Captions): Answers {
  const beforeTheFilm: string[] = [];
  let filming = false;
  let over = false;
  const tell = async (question: string): Promise<void> => {
    captions.say(`Answers OK to "${question.replaceAll('"', '')}"`, 'aside');
    await new Promise((resolve) => { setTimeout(resolve, END_PAUSE); });
  };
  sayOk(page, async (question) => {
    if (over) return;
    if (filming) await tell(question);
    else beforeTheFilm.push(question);
  });
  return {
    done: () => { over = true; },
    filming: async () => {
      filming = true;
      for (const question of beforeTheFilm) await tell(question);
    },
  };
}

async function film(browser: Browser, criterion: Criterion, scene: Scene, folder: string): Promise<Take> {
  const viewport = viewportOf(criterion.options);
  const context = await browser.newContext({
    ...contextOptions(criterion.options),
    ...(scene.storageState ? { storageState: scene.storageState } : {}),
    deviceScaleFactor: SHARPNESS,
  });
  const page = await context.newPage();
  const captions = startCaptions(criterion.steps.length);
  const answered = answersOk(page, captions);
  const watched = watch(page, scene.origin);
  watchRequests(page);
  await open(page, scene.origin, criterion.path ?? '/');
  const { shots, stop } = await startFilm(page, folder, viewport);
  await answered.filming();
  await page.waitForTimeout(STEP_PAUSE);
  const look = scene.look ?? newFraming();
  look.whole ||= !endsInView(criterion.steps);
  const outcome = await perform(page, criterion, { origin: scene.origin, look, watched, answered }, captions);
  if (outcome.held === null) return { ...outcome, clip: null };
  await stop();
  if (outcome.held) scene.atEnd?.(await takeEnd(page));
  await context.close();
  const view = await viewOf(shots.at(-1), outcome, look, viewport);
  await makeClip({ shots, captions: await captions.draw(browser, barOf(view), folder), view, whole: viewport }, scene.clip);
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
  const folder = await fs.mkdtemp(path.join(path.dirname(scene.clip), '.film-'));
  try {
    return await withBrowser((browser) => within(film(browser, criterion, scene, folder), scene.timeout ?? TAKE_TIMEOUT), SHARP);
  } catch (error) {
    return notPlayed(error instanceof CouldNotRun ? error.message : `Couldn't play it: ${firstLine(error)}`);
  } finally {
    await removeFolder(folder);
  }
}
