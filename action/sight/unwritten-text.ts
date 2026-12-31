import type { Locator } from 'playwright';
import type { Area } from '../steps/area.ts';
import { spellingPattern } from '../steps/spellings.ts';
import { SNAPSHOT, takeSnapshot, visibleAreas, type VisibleArea } from './visible-area.ts';

const PLACES = { typed: ['text', 'search', 'email', 'url', 'tel', 'number', 'textarea'], dotted: 'password', pseudos: ['::before', '::after'], strings: /[\w-]+\((?:"(?:[^"\\]|\\.)*"|[^")])*\)|\/.*|"((?:[^"\\]|\\.)*)"/gs, drawnBare: 'input:not([type=checkbox], [type=radio]), select, textarea, img, br, video, audio, canvas, iframe, frame, object, embed'} as const;

const CUT = { fromTheLeft: ['start', 'left', 'justify'], barely: 1, ofALetter: 0.25 } as const;

const NONE = /^none$/;
const UNMOVED = /^(auto|0px)$/;
const between = (negative: string): RegExp => new RegExp(`^(auto|normal|(1?\\d{1,2}|-${negative})(\\.\\d+)?px)$`);
const ABOVE_MINUS_20 = between('1?\\d');
const ABOVE_MINUS_50 = between('[1-4]?\\d');
const ABOVE_MINUS_5 = between('[0-4]');
const HAS_COLOUR = /^(?!rgba\(.*, 0\)$)/;

const PLAINLY_SHOWN: [property: string, value: RegExp][] = [
  ['display', /^(?!none$)/], ['visibility', /^visible$/], ['opacity', /^(?!0$)/], ['position', /^(static|relative)$/], ['overflow', /^visible$/], ['font-size', /^(?![0-3](\.|px))/], ['color', HAS_COLOUR], ['-webkit-text-fill-color', HAS_COLOUR], ['clip', /^auto$/], ['text-indent', ABOVE_MINUS_50], ['letter-spacing', ABOVE_MINUS_5],
  ...['transform', 'translate', 'scale', 'clip-path', 'filter', 'mask-image'].map((property): [string, RegExp] => [property, NONE]),
  ...['top', 'right', 'bottom', 'left'].map((side): [string, RegExp] => [side, UNMOVED]),
  ...['margin', 'padding'].flatMap((space) => ['top', 'right', 'bottom', 'left'].map((side): [string, RegExp] => [`${space}-${side}`, ABOVE_MINUS_20])),
];

interface Words {
  at: number;
  before: string;
  written: string;
  after: string;
  where: 'field' | 'text area' | 'stylesheet' | 'cut off';
}

const withoutEscapes = (words: string): string => words.replace(/\\(?:([0-9a-f]{1,6}) ?|(.))/gis, (_all: string, hex: string | undefined, plain: string) =>
  hex === undefined ? plain : String.fromCodePoint(parseInt(hex, 16)));

function wordsNotWritten(elements: Element[], { typed, dotted, pseudos, strings, drawnBare, plainly }: typeof PLACES & { plainly: typeof PLAINLY_SHOWN }): Words[] {
  const shownIn = (el: Element): string => {
    if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.label ?? '';
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return '';
    if (el.type === dotted) return el.value === '' ? el.placeholder : '';
    return Array.from<string>(typed).includes(el.type) ? el.value || el.placeholder : '';
  };
  const styled = (el: Element): string[] => pseudos.map((pseudo) => {
    const style = getComputedStyle(el, pseudo);
    if (el.matches(drawnBare) || !plainly.every(([property, value]) => value.test(style.getPropertyValue(property)))) return '';
    return [...style.content.matchAll(strings)].map(([, words = '']) => words).join('');
  });
  return elements.flatMap((el, at): Words[] => {
    const inField = shownIn(el);
    if (inField !== '') return [{ at, before: '', written: inField, after: '', where: el instanceof HTMLTextAreaElement && el.value !== '' ? 'text area' : 'field' }];
    const [before = '', after = ''] = styled(el);
    return `${before}${after}`.trim() !== '' && el instanceof HTMLElement ? [{ at, before, written: el.innerText, after, where: 'stylesheet' }] : [];
  });
}

interface Extent {
  takes: VisibleArea;
  start: VisibleArea | null;
  spare: number[];
}

function extentOf(el: Element, { fromTheLeft, barely, ofALetter }: typeof CUT): Extent {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  const { direction, textAlign, fontSize } = getComputedStyle(el);
  const letter = parseFloat(fontSize) * ofALetter;
  const start = el.getClientRects()[0];
  const readsFromTheLeft = direction === 'ltr' && Array.from<string>(fromTheLeft).includes(textAlign);
  return {
    takes: [{ from: left, to: Math.max(right, left + el.clientLeft + el.scrollWidth) }, { from: top, to: Math.max(bottom, top + el.clientTop + el.scrollHeight) }],
    start: readsFromTheLeft && start ? [{ from: start.left, to: start.left + letter }, { from: start.top, to: start.top + letter }] : null,
    spare: [barely, letter],
  };
}

const fits = (part: VisibleArea, edges: VisibleArea, spare: number[]): boolean => part.every(({ from, to }, i) => {
  const [edge, room = 0] = [edges[i], spare[i]];
  return edge !== undefined && from >= edge.from - room && to <= edge.to + room;
});

async function leftInSight(locator: Locator, found: Words, edges: VisibleArea): Promise<Words | null> {
  if (found.where !== 'stylesheet') return found;
  const { takes, start, spare } = await locator.evaluate(extentOf, CUT);
  if (fits(takes, edges, spare)) return found;
  return start && fits(start, edges, spare) ? { ...found, after: '', where: 'cut off' } : null;
}

function says(wanted: RegExp, { before, written, after, where }: Words): boolean {
  if (where === 'field' || where === 'text area') return wanted.test(written);
  const [first, last] = [withoutEscapes(before), withoutEscapes(after)];
  return wanted.test(first) || wanted.test(last) || (wanted.test(first + written + last) && !wanted.test(written));
}

const spelled = (text: string): RegExp => new RegExp(spellingPattern(text.trim()), 'iu');

async function saying(page: Area, text: string): Promise<{ found: Words; locator: Locator }[]> {
  const all = page.locator('body, body *');
  const words = await all.evaluateAll(wordsNotWritten, { ...PLACES, plainly: PLAINLY_SHOWN });
  return words.filter((found) => says(spelled(text), found)).map((found) => ({ found, locator: all.nth(found.at) }));
}

export async function elementsStyledWith(page: Area, text: string): Promise<Locator[]> {
  return (await saying(page, text)).filter(({ found }) => found.where === 'stylesheet').map(({ locator }) => locator);
}

export async function findUnwrittenText(page: Area, text: string, places: Words['where'][]): Promise<{ locator: Locator; where: Words['where'] } | null> {
  for (const { found, locator } of await saying(page, text)) {
    const [edges] = visibleAreas(await locator.evaluateAll(takeSnapshot, { ...SNAPSHOT, text: '', asBox: '*' }));
    const left = edges && await leftInSight(locator, found, edges);
    if (left && places.includes(left.where) && says(spelled(text), left)) return { locator, where: left.where };
  }
  return null;
}
