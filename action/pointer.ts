import type { Page } from 'playwright';

interface Point {
  x: number;
  y: number;
}

const MOVES = 24;
const TOUCH_PAUSE = 400;
const last = new WeakMap<Page, Point>();

const eased = (part: number): number => (part < 0.5 ? 4 * part ** 3 : 1 - (2 - 2 * part) ** 3 / 2);

export async function moveTo(page: Page, to: Point): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const from = last.get(page) ?? { x: width / 2, y: height * 0.9 };
  last.set(page, to);
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
    await page.mouse.move(to.x, to.y);
    await page.waitForTimeout(TOUCH_PAUSE);
    return;
  }
  for (let move = 1; move <= MOVES; move++) {
    const part = eased(move / MOVES);
    await page.mouse.move(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part);
  }
}
