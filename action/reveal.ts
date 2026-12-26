import type { Page } from 'playwright';
import { alike } from './alike.ts';

const FADE_IN = { most: 5, wait: 1000, seen: { opacityProperty: true, visibilityProperty: true } } as const;

async function scrollToFadedOut(elements: Element[], { most, wait, seen }: typeof FADE_IN): Promise<boolean> {
  const root = document.scrollingElement ?? document.documentElement;
  const isShown = (el: Element): boolean => el.checkVisibility(seen);
  const windowOf = (scroller: Element): { top: number; height: number } => (scroller === root ? { top: 0, height: root.clientHeight } : scroller.getBoundingClientRect());
  const outerOf = (el: Element): Element | null => {
    const top = el.getRootNode();
    return el.assignedSlot ?? el.parentElement ?? (top instanceof ShadowRoot ? top.host : null);
  };
  const scrollersAround = (el: Element): Element[] => {
    const around: Element[] = [];
    for (let at = outerOf(el); at; at = outerOf(at)) if (at === root || ['auto', 'scroll'].includes(getComputedStyle(at).overflowY)) around.push(at);
    return around;
  };
  const isInView = (el: Element, scrollers: Element[]): boolean => {
    const box = el.getBoundingClientRect();
    return scrollers.map(windowOf).every(({ top, height }) => box.top >= top && box.bottom <= top + height);
  };
  const scrollTo = (el: Element, scroller: Element): void => {
    const [box, { top, height }] = [el.getBoundingClientRect(), windowOf(scroller)];
    scroller.scrollBy({ top: box.top + box.height / 2 - top - height / 2, behavior: 'instant' });
  };
  const showsUp = async (el: Element): Promise<boolean> => {
    const scrollers = scrollersAround(el);
    if (isInView(el, scrollers)) return false;
    const before = scrollers.map((scroller) => ({ scroller, top: scroller.scrollTop }));
    for (const scroller of scrollers) scrollTo(el, scroller);
    for (const start = performance.now(); performance.now() - start < wait;) {
      if (isShown(el)) return true;
      await new Promise((resolve) => { setTimeout(resolve, 50); });
    }
    for (const { scroller, top } of before) scroller.scrollTo({ top, behavior: 'instant' });
    return false;
  };
  for (const el of elements.filter((one) => one.checkVisibility() && !isShown(one)).slice(0, most)) if (await showsUp(el)) return true;
  return false;
}

export const showsOnScroll = (page: Page, text: string): Promise<boolean> => page.getByText(alike(text)).evaluateAll(scrollToFadedOut, FADE_IN);
