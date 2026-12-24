import type { Page } from 'playwright';

interface Point {
  x: number;
  y: number;
}

const FRAME = 16;
const SHORTEST = 250;
const LONGEST = 650;
const TOUCH_PAUSE = 300;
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
  const time = Math.min(LONGEST, Math.max(SHORTEST, Math.hypot(to.x - from.x, to.y - from.y)));
  const started = Date.now();
  for (let part = 0; part < 1;) {
    part = Math.min(1, (Date.now() - started) / time);
    await page.mouse.move(from.x + (to.x - from.x) * eased(part), from.y + (to.y - from.y) * eased(part));
    if (part < 1) await page.waitForTimeout(FRAME);
  }
}
