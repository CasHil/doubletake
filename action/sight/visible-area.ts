import { SAME_SIGNS } from '../steps/spellings.ts';
import { BOX_RULES } from './page-text.ts';

const { axes, boxless, least } = BOX_RULES;

export const SNAPSHOT = { holdsFixed: BOX_RULES.holdsFixed, willHoldFixed: BOX_RULES.willHoldFixed, contains: BOX_RULES.contains, noBox: 'contents', onTop: ':modal, :popover-open', alike: SAME_SIGNS, asBox: 'input, textarea, option, iframe, frame, object' } as const;

type Wanted = Omit<typeof SNAPSHOT, 'asBox'> & { text: string; asBox: string };
type Axis = (typeof axes)[number];
type Edges = Record<Axis['start' | 'end'], number>;

interface Box extends Edges, Record<Axis['overflow'], string> {
  display: string;
  position: string;
  opacity: number;
  holdsFixed: boolean;
  isPage: boolean;
}

interface Found extends Edges {
  boxesAround: number[];
  isVisible: boolean;
  saysText: boolean;
}

interface PageSize extends Record<Axis['scrolled' | 'page' | 'screen'], number> {
  startsRight: boolean;
  staysPut: boolean;
}

export interface Snapshot {
  found: Found[];
  boxes: Box[];
  page: PageSize;
}

interface Stretch {
  from: number;
  to: number;
}

export type VisibleArea = Stretch[];

export function takeSnapshot(given: Node | Node[], { text, holdsFixed, willHoldFixed, contains, noBox, onTop, alike, asBox }: Wanted): Snapshot {
  const elements = [given].flat().filter((node) => node instanceof Element);
  const boxesAround = (el: Element): Element[] => {
    const boxes: Element[] = [];
    for (let at: Element | null = el; at;) {
      if (getComputedStyle(at).display !== noBox) boxes.push(at);
      const root = at.getRootNode();
      at = at.matches(onTop) ? null : at.assignedSlot ?? at.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
    }
    return boxes;
  };
  const spelled = (words: string): string => alike.reduce((so, [one, other]) => so.replaceAll(one, other), words.normalize('NFKD').replace(/[\s\p{Cf}\p{M}]+/gu, '').toUpperCase());
  const wordsIn = (el: HTMLElement): string => spelled(el instanceof HTMLTextAreaElement ? el.value : el.innerText);
  const says = (el: Element): boolean => !(el instanceof HTMLElement) || el instanceof HTMLInputElement || [el, ...el.querySelectorAll('*')].some((at) => at.shadowRoot) || wordsIn(el).includes(spelled(text));
  const edgesOf = (el: Element, isBox = el.matches(asBox)): Edges => {
    const inside = document.createRange();
    inside.selectNodeContents(el);
    const { left, right, top, bottom } = (isBox ? el : inside).getBoundingClientRect();
    return { left, right, top, bottom };
  };
  const body = document.querySelector('body') ?? document.documentElement;
  const [html, main] = [getComputedStyle(document.documentElement), getComputedStyle(body)];
  const pageElement = html.overflowX === 'visible' && html.overflowY === 'visible' ? body : document.documentElement;
  const measureBox = (at: Element): Box => {
    const style = getComputedStyle(at);
    const { display, position, overflowX, overflowY } = style;
    const holds = holdsFixed.some((property) => style[property] !== 'none') || willHoldFixed.test(style.willChange) || contains.test(style.contain);
    return { ...edgesOf(at, true), display, position, overflowX, overflowY, opacity: Number(style.opacity), holdsFixed: holds, isPage: at === pageElement };
  };
  const measurePage = (): PageSize => {
    const { scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight } = document.scrollingElement ?? document.documentElement;
    const startsRight = main.direction === 'rtl' || main.writingMode.endsWith('-rl');
    const staysPut = ['hidden', 'clip'].includes(html.overflowX === 'visible' ? main.overflowX : html.overflowX);
    return { scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight, startsRight, staysPut };
  };
  const boxesOf = new Map(elements.map((el) => [el, boxesAround(el)]));
  const boxes = [...new Set([...boxesOf.values()].flat())];
  const numbers = new Map(boxes.map((at, i) => [at, i]));
  const findText = ([el, around]: [Element, Element[]]): Found => {
    const isVisible = getComputedStyle(el).visibility === 'visible' && around[0]?.checkVisibility() === true;
    return { ...edgesOf(el), boxesAround: around.flatMap((at) => numbers.get(at) ?? []), isVisible, saysText: isVisible && says(el) };
  };

  const drawnLate = boxes.filter((at) => at instanceof HTMLElement).filter((at) => getComputedStyle(at).contentVisibility === 'auto').map(({ style }) => ({ style, own: style.cssText }));
  for (const { style } of drawnLate) style.setProperty('content-visibility', 'visible', 'important');
  const snapshot = { found: [...boxesOf].map(findText), boxes: boxes.map(measureBox), page: measurePage() };
  for (const { style, own } of drawnLate) style.cssText = own;
  return snapshot;
}

const isDrawn = ({ isVisible }: Found, boxes: Box[]): boolean => isVisible && boxes.every(({ opacity }) => opacity > 0);

function boxesThatHold(boxes: Box[]): Box[] {
  const holding: Box[] = [];
  for (const box of boxes) {
    if (box.isPage) break;
    const position = holding.at(-1)?.position;
    const passesBy = position === 'fixed' || (position === 'absolute' && box.position === 'static');
    if (!passesBy || box.holdsFixed) holding.push(box);
  }
  return holding;
}

const overflowOf = (box: Box, { overflow }: Axis): string => (boxless.some((display) => display === box.display) ? 'visible' : box[overflow]);
const cutsOff = (box: Box, axis: Axis): boolean => overflowOf(box, axis) !== 'visible';
const scrolls = (box: Box, axis: Axis): boolean => ['auto', 'scroll'].includes(overflowOf(box, axis));
const overlap = (one: Stretch, other: Stretch): Stretch => ({ from: Math.max(one.from, other.from), to: Math.min(one.to, other.to) });
const isSeen = ({ from, to }: Stretch): boolean => to - from > least;

function shownBy(holding: Box[], found: Found, axis: Axis): Stretch {
  const { start, end } = axis;
  return holding.reduce((shown, box) => {
    const edges = { from: box[start], to: box[end] };
    if (!cutsOff(box, axis) || !isSeen(shown)) return shown;
    return scrolls(box, axis) ? edges : overlap(shown, edges);
  }, { from: found[start], to: found[end] });
}

function reachableOn(page: PageSize, { start, scrolled, page: length, screen }: Axis, isFixed: boolean): Stretch {
  const isAcross = start === 'left';
  if (isFixed || (page.staysPut && isAcross)) return { from: 0, to: page[screen] };
  const backwards = page.startsRight && isAcross ? page[screen] - page[length] : 0;
  return { from: backwards - page[scrolled], to: backwards + page[length] - page[scrolled] };
}

function areaBefore(holding: Box[], axis: Axis): Stretch {
  const scroller = holding.findIndex((box) => scrolls(box, axis));
  const cutting = holding.slice(0, scroller === -1 ? undefined : scroller).filter((box) => cutsOff(box, axis));
  return { from: Math.max(...cutting.map((box) => box[axis.start])), to: Math.min(...cutting.map((box) => box[axis.end])) };
}

export function visibleAreas({ found, boxes, page }: Snapshot): (VisibleArea | null)[] {
  return found.map((one) => {
    const around = one.boxesAround.flatMap((i) => boxes[i] ?? []);
    const holding = boxesThatHold(around);
    const isFixed = holding.at(-1)?.position === 'fixed';
    const canBeReached = axes.every((axis) => isSeen(overlap(shownBy(holding, one, axis), reachableOn(page, axis, isFixed))));
    return one.saysText && isDrawn(one, around) && canBeReached ? axes.map((axis) => areaBefore(holding, axis)) : null;
  });
}
