import type { Page } from 'playwright';

const SIGHT = {
  axes: [
    { start: 'left', end: 'right', overflow: 'overflowX', scrolled: 'scrollLeft', page: 'scrollWidth', screen: 'clientWidth' },
    { start: 'top', end: 'bottom', overflow: 'overflowY', scrolled: 'scrollTop', page: 'scrollHeight', screen: 'clientHeight' },
  ],
  least: 1,
} as const;

function textInSight({ axes, least }: typeof SIGHT): string {
  const root = document.scrollingElement ?? document.documentElement;
  const cutOff = (text: Text): boolean => {
    const range = document.createRange();
    range.selectNodeContents(text);
    if (range.getClientRects().length === 0) return false;
    const containers: Element[] = [];
    let position = '';
    for (let at = text.parentElement; at && at !== document.body && position !== 'fixed'; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (position === 'absolute' && style.position === 'static' && style.transform === 'none') continue;
      containers.push(at);
      ({ position } = style);
    }
    const box = range.getBoundingClientRect();
    return axes.some(({ start, end, overflow, scrolled, page, screen }) => {
      const shown = containers.reduce(({ from, to }, container) => {
        const [edge, how] = [container.getBoundingClientRect(), getComputedStyle(container)[overflow]];
        if (how === 'visible' || to - from <= least) return { from, to };
        if (how === 'auto' || how === 'scroll') return { from: edge[start], to: edge[end] };
        return { from: Math.max(from, edge[start]), to: Math.min(to, edge[end]) };
      }, { from: box[start], to: box[end] });
      const reach = position === 'fixed' ? { from: 0, to: root[screen] } : { from: -root[scrolled], to: root[page] - root[scrolled] };
      return Math.min(shown.to, reach.to) - Math.max(shown.from, reach.from) <= least;
    });
  };
  const texts: Text[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (walker.currentNode instanceof Text) texts.push(walker.currentNode);
  for (const text of texts.filter(cutOff)) text.data = '';
  return document.body.innerText;
}

export async function takeWords(page: Page): Promise<string[]> {
  const text = await page.evaluate(textInSight, SIGHT);
  return text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
