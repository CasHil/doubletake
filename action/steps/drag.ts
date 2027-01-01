import type { ElementHandle, Page } from 'playwright';
import type { Spot } from '../film/close-up.ts';

const RULES = {
  own: 'a, button, input, select, textarea, [contenteditable]',
  loose: '[draggable=true]',
  heading: 'th, [role=columnheader]',
  below: 24,
  edge: 8,
  tall: 2.5,
  tries: 8,
} as const;

export type Point = Pick<Spot, 'x' | 'y'>;

function pointToGrab(name: Element, { row, own, loose, tries }: typeof RULES & { row: Element | null }): Point & { aside: number } {
  const { x, y, width, height } = name.getBoundingClientRect();
  const middle = { x: x + width / 2, y: y + height / 2 };
  const holder = name.closest(loose) ?? row;
  const control = name.closest(own);
  if (!holder) return { ...middle, aside: 0 };
  const box = holder.getBoundingClientRect();
  const from = (point: Point): Point & { aside: number } => ({ ...point, aside: point.x - box.x - box.width / 2 });
  if (!control || control.contains(holder)) return from(middle);
  const parts = Array.from({ length: tries }, (_, i) => (i + 0.5) / tries);
  const free = parts.flatMap((across) => parts.map((down) => ({ x: box.x + box.width * across, y: box.y + box.height * down }))).filter((point) => {
    const hit = document.elementFromPoint(point.x, point.y);
    return hit !== null && holder.contains(hit) && !hit.closest(own);
  });
  const far = (point: Point): number => Math.hypot(point.x - middle.x, point.y - middle.y);
  return from(free.toSorted((one, other) => far(one) - far(other))[0] ?? middle);
}

function pointToDrop(name: Element, { row, aside, heading, below, edge, tall }: typeof RULES & { row: Element | null; aside: number }): Point {
  const text = name.getBoundingClientRect();
  const column = name.closest(heading)?.getBoundingClientRect();
  const box = column ?? (row ?? name).getBoundingClientRect();
  const x = Math.min(box.right - edge, Math.max(box.x + edge, box.x + box.width / 2 + aside));
  if (column) return { x, y: column.bottom + below };
  const hasRoom = box.height > text.height * tall && text.bottom + below < box.bottom - edge;
  return { x, y: hasRoom ? text.bottom + below : box.y + box.height / 2 };
}

const isOnScreen = (page: Page, { x, y }: Point): boolean => {
  const { width, height } = page.viewportSize() ?? { width: Infinity, height: Infinity };
  return x > 0 && y > 0 && x < width && y < height;
};

export interface End {
  name: ElementHandle<Element>;
  row: ElementHandle<Element> | null;
}

function isClear(el: Element): boolean {
  const { x, y, width, height, right, bottom } = el.getBoundingClientRect();
  const hit = document.elementFromPoint(x + width / 2, y + height / 2);
  return x >= 0 && y >= 0 && right <= innerWidth && bottom <= innerHeight && hit !== null && (el.contains(hit) || hit.contains(el));
}

async function scrollToBoth(first: End, second: End): Promise<void> {
  await first.name.evaluate((el) => { el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); });
  await second.name.evaluate((el) => { el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); });
}

export async function pathBetween(page: Page, from: End, to: End, scrollsLess = false): Promise<{ from: Point; to: Point } | null> {
  const stays = scrollsLess && (await from.name.evaluate(isClear)) && (await to.name.evaluate(isClear));
  for (const order of [...(stays ? [null] : []), [from, to], [to, from]] as const) {
    if (order) await scrollToBoth(...order);
    const { aside, ...grab } = await from.name.evaluate(pointToGrab, { ...RULES, row: from.row });
    const drop = await to.name.evaluate(pointToDrop, { ...RULES, row: to.row, aside });
    if (isOnScreen(page, grab) && isOnScreen(page, drop)) return { from: grab, to: drop };
  }
  return null;
}

export const areThere = async (ends: End[]): Promise<boolean> => (await Promise.all(ends.map(({ name }) => name.evaluate((el) => el.isConnected)))).every(Boolean);
