import type { Dialog, Locator, Page, Request } from 'playwright';
import { CouldNotRun, firstLine } from '../errors.ts';

export const TIMEOUT = 5000;
const LOAD_TIMEOUT = 30_000;
const IDLE_TIMEOUT = 3000;
export const PATIENCE = 25_000;
const AFTER_LOADING = 1000;
const POLL = 100;

export async function until<T>(look: () => Promise<T | null>, timeout = TIMEOUT): Promise<T | null> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const found = await look();
    if (found !== null || Date.now() > deadline) return found;
    await new Promise((resolve) => { setTimeout(resolve, POLL); });
  }
}

const MOVES_ON = /^(?:[\w.]+: |Protocol error \([\w.]+\): )*(?:Execution context was destroyed|Cannot find context with specified id|Unable to retrieve content because the page is navigating)/;

export const pageChanged = (error: unknown): boolean => error instanceof Error && MOVES_ON.test(error.message);

function pageUrl(origin: string, path: string): string {
  const url = new URL(path, origin);
  if (url.origin !== new URL(origin).origin) throw new Error(`"${path}" is outside the app.`);
  return url.href;
}

export function sayOk(page: Page, heard: (question: string) => Promise<void> | void): void {
  const answer = async (dialog: Dialog): Promise<void> => {
    if (dialog.type() !== 'beforeunload') await heard(dialog.message());
    await dialog.accept(dialog.defaultValue());
  };
  page.on('dialog', (dialog) => { answer(dialog).catch(() => undefined); });
}

const LISTENS = new Set(['eventsource', 'websocket', 'media', 'ping']);
const pending = new WeakMap<Page, Map<Request, { since: number; streams: boolean }>>();

const framed = new WeakSet<Page>();

export const watchFrames = (page: Page): void => { page.on('frameattached', () => { framed.add(page); }); };
export const hadFrames = (page: Page): boolean => framed.has(page) || page.frames().length > 1;

export function watchRequests(page: Page): void {
  const busy = new Map<Request, { since: number; streams: boolean }>();
  pending.set(page, busy);
  page.on('request', (request) => { if (!LISTENS.has(request.resourceType())) busy.set(request, { since: Date.now(), streams: false }); });
  page.on('response', (response) => {
    const request = response.request();
    const waiting = busy.get(request);
    if (waiting && response.headers()['content-type']?.startsWith('text/event-stream')) waiting.streams = true;
    if (request.isNavigationRequest() && response.frame() === page.mainFrame()) for (const old of busy.keys()) if (old !== request) busy.delete(old);
  });
  page.on('requestfinished', (request) => { busy.delete(request); });
  page.on('requestfailed', (request) => { busy.delete(request); });
}

const waitingOn = (page: Page): { since: number; streams: boolean }[] => [...(pending.get(page)?.values() ?? [])];
const isLoading = (page: Page): boolean => waitingOn(page).some(({ since, streams }) => !streams && Date.now() - since < PATIENCE);

export const quiet = (page: Page, timeout: number, skipStreams = false): Promise<true | null> => until(async () => (waitingOn(page).every(({ streams }) => skipStreams && streams) ? true : null), timeout);

export async function retryOnNewPage(act: (acts: (now: boolean) => void) => Promise<void>): Promise<void> {
  const deadline = Date.now() + PATIENCE;
  for (;;) {
    let acted = false;
    try {
      await act((now) => { acted = now; });
      return;
    } catch (error) {
      if (acted || !pageChanged(error)) throw error;
      if (Date.now() > deadline) throw new CouldNotRun('The app kept opening other pages, so the step never got to act.', { cause: error });
    }
  }
}

export async function onceLoaded<T>(page: Page, lookNow: () => Promise<T | null>, timeout = TIMEOUT): Promise<T | null> {
  const look = (): Promise<T | null> => lookNow().catch((error: unknown) => {
    if (pageChanged(error)) return null;
    throw error;
  });
  const soon = await until(look, timeout);
  if (soon !== null || !isLoading(page)) return soon;
  let calmSince = Infinity;
  const late = await until(async () => {
    const found = await look();
    calmSince = isLoading(page) ? Infinity : Math.min(calmSince, Date.now());
    return found !== null || Date.now() - calmSince > AFTER_LOADING ? { found } : null;
  }, PATIENCE);
  return late?.found ?? null;
}

const CLICKED = /click action done/;
const isTimeout = (error: unknown): error is Error => error instanceof Error && error.name === 'TimeoutError';

export const beforeClick = (error: unknown): boolean => isTimeout(error) && !CLICKED.test(error.message);

export async function patiently<T>(page: Page, act: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + PATIENCE;
  for (;;) {
    const loads = isLoading(page) && Date.now() < deadline;
    try {
      return await act();
    } catch (error) {
      if (!loads || !beforeClick(error)) throw error;
    }
  }
}

const opened = (page: Page, timeout: number): Promise<true | null> =>
  until(async () => ([...(pending.get(page)?.keys() ?? [])].some((request) => request.isNavigationRequest()) ? null : true), timeout);

function tooLate(error: unknown): false {
  if (isTimeout(error)) return false;
  throw error;
}

export async function click(target: Locator, how: { force: boolean; timeout: number }): Promise<void> {
  const page = target.page();
  const deadline = Date.now() + LOAD_TIMEOUT;
  const left = (): number => Math.max(1, deadline - Date.now());
  try {
    await target.click(how);
  } catch (error) {
    if (!(error instanceof Error && CLICKED.test(error.message))) throw error;
    const loaded = (await opened(page, left())) && (await page.waitForLoadState('domcontentloaded', { timeout: left() }).then(() => true, tooLate));
    if (!loaded) throw new CouldNotRun(`A click opened a page that was still loading after ${LOAD_TIMEOUT / 1000} seconds.`, { cause: error });
  }
}

const bareHost = (url: URL): string => url.hostname.replace(/^www\./, '').replace(/^127\.0\.0\.1$|^\[::1\]$/, 'localhost');

export function otherSite(page: Page, origin: string): string | null {
  const [now, app] = [new URL(page.url()), new URL(origin)];
  return bareHost(now) === bareHost(app) && (now.port === app.port || bareHost(app) !== 'localhost') ? null : now.host;
}

export function stayInApp(page: Page, origin: string, path: string): void {
  const elsewhere = otherSite(page, origin);
  if (elsewhere !== null) throw new CouldNotRun(`${path} went to ${elsewhere}, which isn't the app.`);
}

const showsSomething = (): true | null =>
  document.body.innerText.trim() !== '' || document.querySelector('img, svg, canvas, video, iframe, input') ? true : null;

export async function open(page: Page, origin: string, path: string): Promise<number> {
  const url = pageUrl(origin, path);
  let status = 0;
  try {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: LOAD_TIMEOUT });
    status = response?.status() ?? 0;
  } catch (error) {
    throw new CouldNotRun(`${path} didn't load: ${firstLine(error)}`, { cause: error });
  }
  if (status >= 500) throw new CouldNotRun(`${path} didn't load: the app answered ${status}.`);
  await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT }).catch(() => undefined);
  const visible = await onceLoaded(page, () => page.evaluate(showsSomething).catch(() => null));
  stayInApp(page, origin, path);
  if (!visible) throw new CouldNotRun(`${path} stayed empty.`);
  return status;
}
