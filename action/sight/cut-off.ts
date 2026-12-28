import { SAME_SIGNS } from '../steps/spellings.ts';
import type { VisibleArea } from './visible-area.ts';

export const LETTER_RULES = { alike: SAME_SIGNS, writesDots: ['block', 'inline-block', 'list-item', 'flow-root', 'table-cell', 'table-caption'] } as const;
const SLACK = 2;

type Box = Record<'left' | 'right' | 'top' | 'bottom', number>;

interface Place {
  boxes: Box[];
  underDots: boolean;
}

export function measureLetters(elements: Element[], { text, alike, writesDots }: typeof LETTER_RULES & { text: string }): Place[][] {
  const spelled = (words: string): string => alike.reduce((so, [one, other]) => so.replaceAll(one, other), words.normalize('NFKD').replace(/[\s\p{Cf}\p{M}]+/gu, '').toUpperCase());
  const lettersOf = (el: Element): { letter: string; node: Text; at: number }[] => {
    const nodes: Text[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (walker.currentNode instanceof Text && walker.currentNode.parentElement?.checkVisibility()) nodes.push(walker.currentNode);
    return nodes.flatMap((node) => node.data.split('').flatMap((one, at) => spelled(one).split('').map((letter) => ({ letter, node, at }))));
  };
  const pen = document.createElement('canvas').getContext('2d');
  const hasDots = ({ textOverflow, overflowX, display, writingMode }: CSSStyleDeclaration): boolean =>
    textOverflow !== 'clip' && overflowX !== 'visible' && writingMode === 'horizontal-tb' && Array.from<string>(writesDots).includes(display);
  const range = document.createRange();
  const boxesOf = (from: Text, start: number, to: Text, end: number): Box[] => {
    range.setStart(from, start);
    range.setEnd(to, end);
    return [...range.getClientRects()].map(({ left, right, top, bottom }) => ({ left, right, top, bottom }));
  };
  const onTheLinesOf = (el: Element): Box[] => [...el.childNodes].flatMap((child) => {
    if (child instanceof Text) return boxesOf(child, 0, child, child.length);
    if (!(child instanceof Element)) return [];
    const { display } = getComputedStyle(child);
    if (display === 'contents') return onTheLinesOf(child);
    return display.startsWith('inline') ? [...child.getClientRects()] : [];
  });
  const dotsCover = (at: Element, boxes: Box[]): boolean => {
    const style = getComputedStyle(at);
    if (!(at instanceof HTMLElement) || !hasDots(style)) return false;
    const inside = onTheLinesOf(at);
    if (pen) pen.font = style.font;
    const edge = at.getBoundingClientRect();
    const [across, down] = [edge.width / at.offsetWidth, edge.height / at.offsetHeight];
    if (Math.abs(across / down - 1) > 0.1) return false;
    const scale = Math.abs(across - 1) * at.offsetWidth < 1 ? 1 : across;
    const dots = scale * (pen?.measureText('…').width ?? 0);
    const from = edge.left + scale * (at.clientLeft + parseFloat(style.paddingLeft));
    const to = edge.right - scale * (at.offsetWidth - at.clientLeft - at.clientWidth + parseFloat(style.paddingRight));
    const isLeftward = style.direction === 'rtl';
    return boxes.some(({ left, right, top, bottom }) => {
      const line = inside.filter((one) => one.top < (top + bottom) / 2 && one.bottom > (top + bottom) / 2);
      return isLeftward ? line.some((one) => one.left < from - scale) && left < from + dots + scale : line.some((one) => one.right > to + scale) && right > to - dots - scale;
    });
  };
  const underDots = (at: Element | null, boxes: Box[]): boolean =>
    at !== null && (dotsCover(at, boxes) || (/^(contents|inline)/.test(getComputedStyle(at).display) && underDots(at.parentElement, boxes)));
  const wanted = spelled(text);
  return elements.map((el) => {
    const letters = lettersOf(el);
    const said = letters.map(({ letter }) => letter).join('');
    return letters.flatMap((from, start) => {
      const to = letters[start + wanted.length - 1];
      if (!to || !said.startsWith(wanted, start)) return [];
      const boxes = boxesOf(from.node, from.at, to.node, to.at + 1);
      return [{ boxes, underDots: underDots(to.node.parentElement, boxes) }];
    });
  });
}

function fits({ left, right, top, bottom }: Box, [across, down]: VisibleArea): boolean {
  if (!across || !down) return true;
  const middle = (top + bottom) / 2;
  return left + SLACK >= across.from && right - SLACK <= across.to && middle >= down.from && middle <= down.to;
}

export const isWhole = (places: Place[], area: VisibleArea): boolean => places.length === 0 || places.some(({ boxes, underDots }) => !underDots && boxes.every((box) => fits(box, area)));
