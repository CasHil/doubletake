import { ALIKE } from './alike.ts';
import type { Window } from './sight.ts';

export const LETTERS = { alike: ALIKE } as const;
const SLACK = 2;

type Box = Record<'left' | 'right' | 'top' | 'bottom', number>;

export function placesOf(elements: Element[], { text, alike }: typeof LETTERS & { text: string }): Box[][][] {
  const spelled = (words: string): string => alike.reduce((so, [one, other]) => so.replaceAll(one, other), words.normalize('NFKD').replace(/[\s\p{Cf}\p{M}]+/gu, '').toUpperCase());
  const lettersOf = (el: Element): { letter: string; node: Text; at: number }[] => {
    const nodes: Text[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (walker.currentNode instanceof Text && walker.currentNode.parentElement?.checkVisibility()) nodes.push(walker.currentNode);
    return nodes.flatMap((node) => node.data.split('').flatMap((one, at) => spelled(one).split('').map((letter) => ({ letter, node, at }))));
  };
  const wanted = spelled(text);
  return elements.map((el) => {
    const letters = lettersOf(el);
    const said = letters.map(({ letter }) => letter).join('');
    return letters.flatMap((from, start) => {
      const to = letters[start + wanted.length - 1];
      if (!to || !said.startsWith(wanted, start)) return [];
      const range = document.createRange();
      range.setStart(from.node, from.at);
      range.setEnd(to.node, to.at + 1);
      return [[...range.getClientRects()].map(({ left, right, top, bottom }) => ({ left, right, top, bottom }))];
    });
  });
}

function fits({ left, right, top, bottom }: Box, [across, down]: Window): boolean {
  if (!across || !down) return true;
  const middle = (top + bottom) / 2;
  return left + SLACK >= across.from && right - SLACK <= across.to && middle >= down.from && middle <= down.to;
}

export const isWhole = (places: Box[][], window: Window): boolean => places.length === 0 || places.some((boxes) => boxes.every((box) => fits(box, window)));
