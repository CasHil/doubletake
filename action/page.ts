import type { Dialog, Page } from 'playwright';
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

const showsSomething = (): true | null =>
  document.body.innerText.trim() !== '' || document.querySelector('img, svg, canvas, video, iframe, input') ? true : null;

export async function open(page: Page, origin: string, path: string): Promise<void> {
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
  if (!visible) throw new CouldNotRun(`${path} stayed empty.`);
}
