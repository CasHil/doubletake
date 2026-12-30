import type { Frame, Page } from 'playwright';
import type { Area } from './area.ts';
import { findRows, markedRow } from './find-row.ts';

function onlyInRow(page: Page): Area {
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
