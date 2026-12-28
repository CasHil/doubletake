import type { Locator } from 'playwright';
import type { Spot } from './focus.ts';

const WHOLE = 'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="alert"], [role="status"]';
const ROW = 'tr, [role="row"]';
const STILL = { frames: 5, atMost: 1500 };

const ACROSS = [0.02, 0.25, 0.5, 0.75, 0.98];

export const isInView = (locator: Locator, timeout: number): Promise<boolean> =>
  locator.evaluate(async (el, across) => {
    const lineage = (node: Element | null): Element[] => {
      if (!node) return [];
      const root = node.getRootNode();
      return [node, ...lineage(node.assignedSlot ?? node.parentElement ?? (root instanceof ShadowRoot ? root.host : null))];
    };
    const deepest = (x: number, y: number, root: Document | ShadowRoot): Element | null => {
      const hit = root.elementFromPoint(x, y);
      return hit?.shadowRoot && hit.shadowRoot !== root ? deepest(x, y, hit.shadowRoot) ?? hit : hit;
    };
    const isOnTop = (at: Element, points: { x: number; y: number }[]): boolean => {
      const uncovered = points.every(({ x, y }) => {
        const hit = deepest(x, y, at.ownerDocument);
        return hit !== null && (lineage(hit).includes(at) || lineage(at).includes(hit));
      });
      const view = at.ownerDocument.defaultView;
      if (!uncovered || !view || view === view.parent) return uncovered && view !== null;
      const frame = view.frameElement;
      if (!frame) return false;
      const { x: left, y: top } = frame.getBoundingClientRect();
      return isOnTop(frame, points.map(({ x, y }) => ({ x: x + left + frame.clientLeft, y: y + top + frame.clientTop })));
    };
    const box = el.getBoundingClientRect();
    if (!isOnTop(el, across.flatMap((x) => across.map((y) => ({ x: box.x + box.width * x, y: box.y + box.height * y }))))) return false;
    return new Promise<boolean>((resolve) => {
      const observer = new IntersectionObserver(([seen]) => { observer.disconnect(); resolve((seen?.intersectionRatio ?? 0) > 0.99); });
      observer.observe(el);
    });
  }, ACROSS, { timeout });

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
