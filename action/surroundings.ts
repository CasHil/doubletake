import type { Locator } from 'playwright';
import type { Spot } from './focus.ts';
import { withoutCursor } from './overlay.ts';

const WHOLE = 'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="alert"], [role="status"]';
const ROW = 'tr, [role="row"]';
const STILL = { frames: 5, atMost: 1500 };

const isUncovered = (locator: Locator, timeout: number): Promise<boolean> =>
  locator.evaluate((el) => new Promise<boolean>((resolve) => {
    const uncovered: IntersectionObserverInit & { trackVisibility: boolean; delay: number } = { trackVisibility: true, delay: 100 };
    const observer = new IntersectionObserver(([seen]) => {
      observer.disconnect();
      resolve(seen !== undefined && seen.intersectionRatio > 0.99 && 'isVisible' in seen && seen.isVisible === true);
    }, uncovered);
    observer.observe(el);
  }), undefined, { timeout });

export const isInView = async (locator: Locator, timeout: number): Promise<boolean> =>
  await isUncovered(locator, timeout) || withoutCursor(locator.page(), () => isUncovered(locator, timeout));

export async function standStill(locator: Locator, timeout: number): Promise<void> {
  await locator.evaluate(async (el, { frames, atMost }) => {
    const until = performance.now() + atMost;
    let last = '';
    for (let same = 0; same < frames && performance.now() < until;) {
      const now = JSON.stringify(el.getBoundingClientRect());
      same = now === last ? same + 1 : 0;
      last = now;
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
    }
  }, STILL, { timeout });
}

export async function surroundingsOf(locator: Locator, timeout: number): Promise<Spot[]> {
  return locator.evaluate((el, { whole, row }) => {
    const holder = el.closest(whole);
    const inHolder = holder ? [holder, ...holder.querySelectorAll('*')].filter((node) => node.contains(el)) : [];
    const boxes = inHolder.map((node) => node.getBoundingClientRect());
    const largest = boxes.find(({ width, height }, i) => (i === 0 ? width < innerWidth || height < innerHeight : width < innerWidth && height < innerHeight));
    const first = el.closest(row)?.firstElementChild?.getBoundingClientRect();
    return [first, largest].flatMap((box) => (box ? [{ x: box.x, y: box.y, width: box.width, height: box.height }] : []));
  }, { whole: WHOLE, row: ROW }, { timeout });
}
