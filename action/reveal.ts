import type { ElementHandle, Locator } from 'playwright';
import { until } from './page.ts';

const MOST = 5;
const WAIT = 1000;

function scrollToMiddle(el: Node): { back: () => void } | null {
  if (!(el instanceof Element)) return null;
  const root = document.scrollingElement ?? document.documentElement;
  const windowOf = (scroller: Element): { top: number; height: number } => (scroller === root ? { top: 0, height: root.clientHeight } : scroller.getBoundingClientRect());
  const scrolls = (at: Element): boolean => at === root || ['auto', 'scroll'].includes(getComputedStyle(at).overflowY);
  const around: Element[] = [];
  for (let at: Element | null = el; at;) {
    const top = at.getRootNode();
    at = at.assignedSlot ?? at.parentElement ?? (top instanceof ShadowRoot ? top.host : null);
    if (at) around.push(at);
  }
  const scrollers = around.filter(scrolls);
  const before = scrollers.map((scroller) => ({ scroller, top: scroller.scrollTop }));
  const { top: start } = el.getBoundingClientRect();
  for (const scroller of scrollers) {
    const [box, { top, height }] = [el.getBoundingClientRect(), windowOf(scroller)];
    scroller.scrollBy({ top: box.top + box.height / 2 - top - height / 2, behavior: 'instant' });
  }
  if (el.getBoundingClientRect().top === start) return null;
  return { back: () => { for (const { scroller, top } of before) scroller.scrollTo({ top, behavior: 'instant' }); } };
}

async function lookAt<T>(el: ElementHandle, look: () => Promise<T | null>): Promise<T | null> {
  const scrolled = await el.evaluateHandle(scrollToMiddle);
  const moved = await scrolled.evaluate((position) => position !== null);
  const found = moved ? await until(look, WAIT) : null;
  if (found === null) await scrolled.evaluate((position) => position?.back());
  return found;
}

export async function whileScrolledTo<T>(places: Locator, look: () => Promise<T | null>): Promise<T | null> {
  let tried = 0;
  for (const el of await places.elementHandles()) {
    if (tried === MOST) return null;
    if (!(await el.evaluate((place) => place instanceof Element && place.checkVisibility()))) continue;
    tried += 1;
    const found = await lookAt(el, look);
    if (found !== null) return found;
  }
  return null;
}
