import type { Page } from 'playwright';
import { changesIn } from '../compare/line-diff.ts';

export const BOX_RULES = {
  axes: [
    { start: 'left', end: 'right', overflow: 'overflowX', scrolled: 'scrollLeft', page: 'scrollWidth', screen: 'clientWidth' },
    { start: 'top', end: 'bottom', overflow: 'overflowY', scrolled: 'scrollTop', page: 'scrollHeight', screen: 'clientHeight' },
  ],
  holdsFixed: ['transform', 'translate', 'scale', 'rotate', 'perspective', 'filter', 'backdropFilter'],
  willHoldFixed: /transform|translate|scale|rotate|perspective|filter/,
  contains: /paint|layout|strict|content/,
  boxless: ['contents', 'inline'],
  least: 1,
} as const;

function textInSight({ axes, holdsFixed, willHoldFixed, contains, boxless, least }: typeof BOX_RULES): string {
  const root = document.scrollingElement ?? document.documentElement;
  const [html, main] = [getComputedStyle(document.documentElement), getComputedStyle(document.body)];
  const startsRight = main.direction === 'rtl' || main.writingMode.endsWith('-rl');
  const staysPut = ['hidden', 'clip'].includes(html.overflowX === 'visible' ? main.overflowX : html.overflowX);
  const last = html.overflowX === 'visible' && html.overflowY === 'visible' ? document.body : document.documentElement;
  const cutOff = (text: Text): boolean => {
    const range = document.createRange();
    range.selectNodeContents(text);
    if (range.getClientRects().length === 0) return false;
    const containers: Element[] = [];
    let position = '';
    for (let at = text.parentElement; at && at !== last; at = at.parentElement) {
      const style = getComputedStyle(at);
      const passesBy = position === 'fixed' || (position === 'absolute' && style.position === 'static');
      const holds = holdsFixed.some((property) => style[property] !== 'none') || willHoldFixed.test(style.willChange) || contains.test(style.contain);
      if (passesBy && !holds) continue;
      containers.push(at);
      ({ position } = style);
    }
    const box = range.getBoundingClientRect();
    return axes.some(({ start, end, overflow, scrolled, page, screen }) => {
      const shown = containers.reduce(({ from, to }, container) => {
        const [edge, style] = [container.getBoundingClientRect(), getComputedStyle(container)];
        const how = boxless.some((display) => display === style.display) ? 'visible' : style[overflow];
        if (how === 'visible' || to - from <= least) return { from, to };
        if (how === 'auto' || how === 'scroll') return { from: edge[start], to: edge[end] };
        return { from: Math.max(from, edge[start]), to: Math.min(to, edge[end]) };
      }, { from: box[start], to: box[end] });
      const backwards = startsRight && start === 'left' ? root[screen] - root[page] : 0;
      const reach = position === 'fixed' || (staysPut && start === 'left') ? { from: 0, to: root[screen] } : { from: backwards - root[scrolled], to: backwards + root[page] - root[scrolled] };
      return Math.min(shown.to, reach.to) - Math.max(shown.from, reach.from) <= least;
    });
  };
  const texts: Text[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (walker.currentNode instanceof Text && walker.currentNode.data.trim()) texts.push(walker.currentNode);
  const hidden = texts.filter(cutOff);
  const fill = (words: string[]): void => { for (const [i, text] of hidden.entries()) text.data = words[i] ?? ''; };
  const words = hidden.map(({ data }) => data);
  fill([]);
  const inSight = document.body.innerText;
  fill(words);
  return inSight;
}

const EVERY_VISIT_ANOTHER = '…';

function sharedBy(one: string[], other: string[], instead: (one: string[], other: string[]) => string[]): string[] {
  const shared: string[] = [];
  let at = 0;
  for (const { before, after } of changesIn(one, other)) {
    shared.push(...one.slice(at, before.from), ...instead(one.slice(before.from, before.to), other.slice(after.from, after.to)));
    at = before.to;
  }
  return [...shared, ...one.slice(at)];
}

function steadyLine(one: string, other: string): string {
  const [words, otherWords] = [one.split(' '), other.split(' ')];
  const steady = sharedBy(words, otherWords, () => [EVERY_VISIT_ANOTHER]);
  const shared = steady.filter((word) => word !== EVERY_VISIT_ANOTHER).length;
  return shared * 2 < Math.max(words.length, otherWords.length) ? EVERY_VISIT_ANOTHER : steady.join(' ');
}

export const steadyLines = (one: string[], other: string[]): string[] =>
  sharedBy(one, other, (a, b) => (a.length === b.length ? a.map((line, i) => steadyLine(line, b[i] ?? '')) : [EVERY_VISIT_ANOTHER]));

const linesOf = (text: string): string[] => text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);

export const readVisibleLines = async (page: Page): Promise<string[]> => linesOf(await page.evaluate(textInSight, BOX_RULES));

export const readAllLines = async (page: Page): Promise<string[]> => linesOf(await page.evaluate(() => document.body.innerText));
