import type { Dialog, Page, Request } from 'playwright';
import { CouldNotRun, firstLine } from './errors.ts';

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
const pending = new WeakMap<Page, Map<Request, number>>();

export function watchRequests(page: Page): void {
  const busy = new Map<Request, number>();
  pending.set(page, busy);
  page.on('request', (request) => { if (!LISTENS.has(request.resourceType())) busy.set(request, Date.now()); });
  page.on('requestfinished', (request) => { busy.delete(request); });
  page.on('requestfailed', (request) => { busy.delete(request); });
}

const isBusy = (page: Page): boolean => [...(pending.get(page)?.values() ?? [])].some((since) => Date.now() - since < PATIENCE);

export const quiet = (page: Page, timeout: number): Promise<true | null> => until(async () => (isBusy(page) ? null : true), timeout);

export async function onceLoaded<T>(page: Page, look: () => Promise<T | null>): Promise<T | null> {
  const soon = await until(look);
  if (soon !== null || !isBusy(page)) return soon;
  let calmSince = Infinity;
  const late = await until(async () => {
    const found = await look();
    calmSince = isBusy(page) ? Infinity : Math.min(calmSince, Date.now());
    return found !== null || Date.now() - calmSince > AFTER_LOADING ? { found } : null;
  }, PATIENCE);
  return late?.found ?? null;
}

const bareHost = (url: URL): string => url.hostname.replace(/^www\./, '').replace(/^127\.0\.0\.1$|^\[::1\]$/, 'localhost');

function leftFor(page: Page, origin: string): string | null {
  const [now, app] = [new URL(page.url()), new URL(origin)];
  return bareHost(now) === bareHost(app) && (now.port === app.port || bareHost(app) !== 'localhost') ? null : now.host;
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
  const elsewhere = leftFor(page, origin);
  if (elsewhere !== null) throw new CouldNotRun(`${path} went to ${elsewhere}, which isn't the app.`);
  const visible = await until(() => page.evaluate(showsSomething).catch(() => null));
  if (!visible) throw new CouldNotRun(`${path} stayed empty.`);
  return status;
}
