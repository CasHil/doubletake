import type { Dialog, Page, Request } from 'playwright';
import { CouldNotRun, firstLine } from './errors.ts';

export const TIMEOUT = 5000;
const LOAD_TIMEOUT = 30_000;
const IDLE_TIMEOUT = 3000;
const POLL = 100;

export async function until<T>(look: () => Promise<T | null>, timeout = TIMEOUT): Promise<T | null> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const found = await look();
    if (found !== null || Date.now() > deadline) return found;
    await new Promise((resolve) => { setTimeout(resolve, POLL); });
  }
}

const MOVES_ON = /context was destroyed|navigat|cannot find context/i;

export const movedOn = (error: unknown): boolean => error instanceof Error && MOVES_ON.test(error.message);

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
const pending = new WeakMap<Page, { busy: Set<Request>; streams: Set<Request> }>();

const framed = new WeakSet<Page>();

export const watchFrames = (page: Page): void => { page.on('frameattached', () => { framed.add(page); }); };
export const hadFrames = (page: Page): boolean => framed.has(page) || page.frames().length > 1;

export function watchRequests(page: Page): void {
  const busy = new Set<Request>();
  const streams = new Set<Request>();
  pending.set(page, { busy, streams });
  page.on('request', (request) => { if (!LISTENS.has(request.resourceType())) busy.add(request); });
  page.on('response', (response) => {
    const request = response.request();
    if (response.headers()['content-type']?.startsWith('text/event-stream')) streams.add(request);
    if (request.isNavigationRequest() && response.frame() === page.mainFrame()) for (const old of busy) if (old !== request) { busy.delete(old); streams.delete(old); }
  });
  page.on('requestfinished', (request) => { busy.delete(request); streams.delete(request); });
  page.on('requestfailed', (request) => { busy.delete(request); streams.delete(request); });
}

export const quiet = (page: Page, timeout: number, skipStreams = false): Promise<true | null> => until(async () => {
  const watched = pending.get(page);
  const waiting = watched ? [...watched.busy].filter((request) => !(skipStreams && watched.streams.has(request))) : [];
  return waiting.length === 0 ? true : null;
}, timeout);

const bareHost = (url: URL): string => url.hostname.replace(/^www\./, '').replace(/^127\.0\.0\.1$|^\[::1\]$/, 'localhost');

export function leftFor(page: Page, origin: string): string | null {
  const [now, app] = [new URL(page.url()), new URL(origin)];
  return bareHost(now) === bareHost(app) && (now.port === app.port || bareHost(app) !== 'localhost') ? null : now.host;
}

export function stayInApp(page: Page, origin: string, path: string): void {
  const elsewhere = leftFor(page, origin);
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
  const visible = await until(() => page.evaluate(showsSomething).catch(() => null));
  stayInApp(page, origin, path);
  if (!visible) throw new CouldNotRun(`${path} stayed empty.`);
  return status;
}
