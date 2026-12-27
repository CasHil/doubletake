import { ALIKE } from './alike.ts';
import { REACH } from './words.ts';

export const SIGHT = { ...REACH, noBox: 'contents', onTop: ':modal, :popover-open', alike: ALIKE, measured: 'input, textarea, option, iframe, frame, object' } as const;

export type Window = { from: number; to: number }[];

type Wanted = Omit<typeof SIGHT, 'measured'> & { text: string; measured: string };

export function windowsInSight(given: Node | Node[], { text, axes, holdsFixed, willHoldFixed, contains, boxless, noBox, onTop, least, alike, measured }: Wanted): (Window | null)[] {
  const elements = [given].flat().filter((node) => node instanceof Element);
  const body = document.querySelector('body') ?? document.documentElement;
  const spelled = (words: string): string => alike.reduce((so, [one, other]) => so.replaceAll(one, other), words.normalize('NFKD').replace(/[\s\p{Cf}\p{M}]+/gu, '').toUpperCase());
  const boxesAround = (el: Element): Element[] => {
    const boxes: Element[] = [];
    for (let at: Element | null = el; at;) {
      if (getComputedStyle(at).display !== noBox) boxes.push(at);
      const root = at.getRootNode();
      at = at.matches(onTop) ? null : at.assignedSlot ?? at.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
    }
    return boxes;
  };
  const appears = (el: Element): boolean => getComputedStyle(el).visibility === 'visible' && boxesAround(el)[0]?.checkVisibility() === true && boxesAround(el).every((at) => Number(getComputedStyle(at).opacity) > 0);
  const hides = (at: Element, overflow: Wanted['axes'][number]['overflow']): string => (Array.from<string>(boxless).includes(getComputedStyle(at).display) ? 'visible' : getComputedStyle(at)[overflow]);
  const root = document.scrollingElement ?? document.documentElement;
  const [html, main] = [getComputedStyle(document.documentElement), getComputedStyle(body)];
  const startsRight = main.direction === 'rtl' || main.writingMode.endsWith('-rl');
  const staysPut = ['hidden', 'clip'].includes(html.overflowX === 'visible' ? main.overflowX : html.overflowX);
  const last = html.overflowX === 'visible' && html.overflowY === 'visible' ? body : document.documentElement;
  const drawnLate = elements.flatMap(boxesAround).filter((at) => at instanceof HTMLElement).filter((at) => getComputedStyle(at).contentVisibility === 'auto').map(({ style }) => ({ style, own: style.cssText }));
  for (const { style } of drawnLate) style.setProperty('content-visibility', 'visible', 'important');
  const placed = elements.map((el) => {
    const around: Element[] = [];
    let position = '';
    for (const at of boxesAround(el)) {
      if (at === last) break;
      const style = getComputedStyle(at);
      const passesBy = position === 'fixed' || (position === 'absolute' && style.position === 'static');
      if (passesBy && !holdsFixed.some((property) => style[property] !== 'none') && !willHoldFixed.test(style.willChange) && !contains.test(style.contain)) continue;
      around.push(at);
      ({ position } = style);
    }
    const inside = document.createRange();
    inside.selectNodeContents(el);
    return { el, around, position, box: (el.matches(measured) ? el : inside).getBoundingClientRect() };
  });
  const reachable = placed.map(({ el, around, position, box }) => appears(el) && axes.every(({ start, end, overflow, scrolled, page, screen }) => {
    const left = around.reduce(({ from, to }, at) => {
      const [edge, how] = [at.getBoundingClientRect(), hides(at, overflow)];
      if (how === 'visible' || to - from <= least) return { from, to };
      if (how === 'auto' || how === 'scroll') return { from: edge[start], to: edge[end] };
      return { from: Math.max(from, edge[start]), to: Math.min(to, edge[end]) };
    }, { from: box[start], to: box[end] });
    const backwards = startsRight && start === 'left' ? root[screen] - root[page] : 0;
    const isFixed = position === 'fixed' || (staysPut && start === 'left');
    const reach = isFixed ? { from: 0, to: root[screen] } : { from: backwards - root[scrolled], to: backwards + root[page] - root[scrolled] };
    return Math.min(left.to, reach.to) - Math.max(left.from, reach.from) > least;
  }));
  const wordsIn = (el: HTMLElement): string => spelled(el instanceof HTMLTextAreaElement ? el.value : el.innerText);
  const says = (el: Element): boolean => !(el instanceof HTMLElement) || el instanceof HTMLInputElement || [el, ...el.querySelectorAll('*')].some((at) => at.shadowRoot) || wordsIn(el).includes(spelled(text));
  const windowOf = (around: Element[]): Window => axes.map(({ start, end, overflow }) => {
    const scroller = around.findIndex((at) => ['auto', 'scroll'].includes(hides(at, overflow)));
    const edges = around.slice(0, scroller < 0 ? undefined : scroller).filter((at) => hides(at, overflow) !== 'visible').map((at) => at.getBoundingClientRect());
    return { from: Math.max(...edges.map((edge) => edge[start])), to: Math.min(...edges.map((edge) => edge[end])) };
  });
  const windows = placed.map(({ el, around }, i) => (reachable[i] && says(el) ? windowOf(around) : null));
  for (const { style, own } of drawnLate) style.cssText = own;
  return windows;
}
