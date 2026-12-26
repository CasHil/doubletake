import type { Locator } from 'playwright';
import type { Spot } from './focus.ts';

const WHOLE = 'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="alert"], [role="status"]';
const ROW = 'tr, [role="row"]';
const STILL = { frames: 5, atMost: 1500 };

export const isInView = (locator: Locator, timeout: number): Promise<boolean> =>
  locator.evaluate(async (el) => {
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    if (!hit || !(el.contains(hit) || hit.contains(el))) return false;
    return new Promise<boolean>((resolve) => {
      const observer = new IntersectionObserver(([seen]) => { observer.disconnect(); resolve((seen?.intersectionRatio ?? 0) > 0.99); });
      observer.observe(el);
    });
  }, undefined, { timeout });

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
