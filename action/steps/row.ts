import { setTimeout } from 'node:timers/promises';
import type { Frame, Page } from 'playwright';
import { ringAround } from '../film/overlay.ts';
import type { Spot } from '../film/close-up.ts';
import type { Area } from './area.ts';
import { findRows, markedRow } from './find-row.ts';

const SAYS_AT_MOST = 60;

export function onlyInRow(page: Page): Area {
  const inside = markedRow(page).or(markedRow(page).locator('*'));
  return {
    getByLabel: (...args) => page.getByLabel(...args).and(inside),
    getByPlaceholder: (...args) => page.getByPlaceholder(...args).and(inside),
    getByRole: (...args) => page.getByRole(...args).and(inside),
    getByText: (...args) => page.getByText(...args).and(inside),
    getByTitle: (...args) => page.getByTitle(...args).and(inside),
    locator: (...args) => page.locator(...args).and(inside),
  };
}

const withThoseInside = (frame: Frame): Frame[] => [frame, ...frame.childFrames().flatMap(withThoseInside)];

export async function framesInRow(page: Page): Promise<Frame[]> {
  const holders = await markedRow(page).locator('iframe, frame').elementHandles();
  const frames = await Promise.all(holders.map((holder) => holder.contentFrame()));
  return frames.flatMap((frame) => (frame ? withThoseInside(frame) : []));
}

export async function areaOf(page: Page, row: string | undefined): Promise<Area | null> {
  if (row === undefined) return page;
  return (await findRows(page, row)) === 1 ? onlyInRow(page) : null;
}

export async function whyNoRow(page: Page, row: string): Promise<string | null> {
  const rows = await findRows(page, row);
  if (rows === 1) return null;
  if (rows === 'unclear') return `It isn't clear where the row or card with "${row}" ends. Give it a role, such as \`role="listitem"\`, or make it an \`<article>\` or an \`<li>\`.`;
  if (rows > 1) return `${rows} rows or cards say "${row}", so it isn't clear which one is meant. Use a text that only one of them has.`;
  const isThere = (await page.getByText(row).filter({ visible: true }).count()) > 0;
  return isThere ? `"${row}" is on the page, but not in something that Doubletake sees as a row or card.` : `No row or card says "${row}".`;
}

export async function rowSays(page: Page, timeout: number): Promise<string> {
  const words = (await markedRow(page).innerText({ timeout })).replace(/\s+/g, ' ').trim();
  return words.length > SAYS_AT_MOST ? `${words.slice(0, SAYS_AT_MOST)}…` : words;
}

export const ringRow = (page: Page, timeout: number): Promise<Spot> => markedRow(page).evaluate(ringAround, 'row' as const, { timeout });

const LOOK_AGAIN = 50;

export async function whileRowIsMarked<T>(page: Page, row: string, act: () => Promise<T>): Promise<T> {
  const step = { isDone: false };
  const markAgain = async (): Promise<void> => {
    while (!step.isDone) {
      const isLost = (await markedRow(page).count().catch(() => 1)) === 0;
      if (isLost) await findRows(page, row).catch(() => 0);
      await setTimeout(LOOK_AGAIN);
    }
  };
  const marking = markAgain();
  try {
    return await act();
  } finally {
    step.isDone = true;
    await marking;
  }
}
