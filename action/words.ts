import type { Page } from 'playwright';

const AXES = [['left', 'right', 'overflowX'], ['top', 'bottom', 'overflowY']] as const;

function textOnThePage(axes: typeof AXES): string {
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
    return axes.some(([start, end, overflow]) => {
      let box = range.getBoundingClientRect();
      return containers.some((container) => {
        const [edge, how] = [container.getBoundingClientRect(), getComputedStyle(container)[overflow]];
        if (how === 'auto' || how === 'scroll') box = edge;
        return how !== 'visible' && (box[end] <= edge[start] || box[start] >= edge[end]);
      });
    });
  };
  const texts: Text[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (walker.currentNode instanceof Text) texts.push(walker.currentNode);
  for (const text of texts.filter(cutOff)) text.data = '';
  return document.body.innerText;
}

export async function takeWords(page: Page): Promise<string[]> {
  const text = await page.evaluate(textOnThePage, AXES);
  return text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
