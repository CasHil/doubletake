import type { Page } from 'playwright';
import type { Spot } from './close-up.ts';
import { cue } from './cue.ts';

interface Point {
  x: number;
  y: number;
}

const MOVES = 24;
const TOUCH_PAUSE = 400;
const REST = 250;
const HAND = 72;
const MARGIN = 8;
const FINGER = 48;
const last = new WeakMap<Page, Spot>();
const touched = new WeakSet<Page>();

const eased = (part: number): number => (part < 0.5 ? 4 * part ** 3 : 1 - (2 - 2 * part) ** 3 / 2);

const middleOf = ({ x, y, width, height }: Spot): Point => ({ x: x + width / 2, y: y + height / 2 });

const around = ({ x, y }: Point, width: number, height: number): Spot => ({ x: x - width / 2, y: y - height / 2, width, height });

export function pointedAt(page: Page, part: 'hand' | 'field'): Spot | null {
  const target = last.get(page);
  if (!target) return null;
  return part === 'hand' ? around(middleOf(target), HAND, HAND) : around(middleOf(target), Math.max(HAND, target.width + 2 * MARGIN), Math.max(HAND, target.height + 2 * MARGIN));
}

export function coveredAt(page: Page): Spot | null {
  const target = last.get(page);
  if (!target) return null;
  const { x, y } = middleOf(target);
  return touched.has(page) ? around({ x, y }, FINGER, FINGER) : { x: x - MARGIN, y: y - MARGIN, width: 34, height: 38 };
}

const DRAG = { moves: 36, hold: 250, wiggle: 3 };

export async function dragTo(page: Page, to: Point, letsGo: () => void, holds: () => void = () => {}): Promise<void> {
  const target = last.get(page);
  if (!target) return;
  const from = middleOf(target);
  holds();
  await page.mouse.down();
  try {
    await page.waitForTimeout(DRAG.hold);
    for (let move = 1; move <= DRAG.moves; move++) {
      const part = eased(move / DRAG.moves);
      await page.mouse.move(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part);
    }
    for (const aside of [DRAG.wiggle, 0]) await page.mouse.move(to.x + aside, to.y);
    await page.waitForTimeout(DRAG.hold);
    last.set(page, around(to, HAND, HAND));
    letsGo();
  } finally {
    await page.mouse.up();
  }
  await page.waitForTimeout(REST);
}

export async function moveTo(page: Page, target: Spot): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const to = middleOf(target);
  const earlier = last.get(page);
  const from = earlier ? middleOf(earlier) : { x: width / 2, y: height * 0.9 };
  last.set(page, target);
  cue(page, 'aims');
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
    touched.add(page);
    await page.mouse.move(to.x, to.y);
    await page.waitForTimeout(TOUCH_PAUSE);
    return;
  }
  for (let move = 1; move <= MOVES; move++) {
    const part = eased(move / MOVES);
    await page.mouse.move(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part);
  }
  cue(page, 'arrives');
  await page.waitForTimeout(REST);
}
