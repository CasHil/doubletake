import type { Frame, Locator, Page } from 'playwright';
import { anySpelling } from './alike.ts';
import { SIGHT, windowsInSight } from './sight.ts';

const PLACES = { typed: ['text', 'search', 'email', 'url', 'tel', 'number', 'textarea'], dotted: 'password', pseudos: ['::before', '::after'], strings: /[\w-]+\((?:"(?:[^"\\]|\\.)*"|[^")])*\)|\/.*|"((?:[^"\\]|\\.)*)"/gs, drawnBare: 'input:not([type=checkbox], [type=radio]), select, textarea, img, br, video, audio, canvas, iframe, frame, object, embed', cuts: ['hidden', 'clip'], fromTheLeft: ['start', 'left', 'justify'], inLine: ['inline', 'contents'] } as const;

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

function wordsNotWritten(elements: Element[], { typed, dotted, pseudos, strings, drawnBare, cuts, fromTheLeft, inLine, plainly }: typeof PLACES & { plainly: typeof PLAINLY_SHOWN }): Words[] {
  const shownIn = (el: Element): string => {
    if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.label ?? '';
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return '';
    if (el.type === dotted) return el.value === '' ? el.placeholder : '';
    return Array.from<string>(typed).includes(el.type) ? el.value || el.placeholder : '';
  };
  const boxOf = (el: Element): Element => (Array.from<string>(inLine).includes(getComputedStyle(el).display) && el.parentElement ? boxOf(el.parentElement) : el);
  const isCut = (box: Element): boolean => {
    const { overflowX, overflowY } = getComputedStyle(box);
    return [overflowX, overflowY].some((overflow) => Array.from<string>(cuts).includes(overflow)) && (box.scrollWidth > box.clientWidth || box.scrollHeight > box.clientHeight);
  };
  const isAtTheLeft = (el: Element, pseudo: string): boolean => {
    const { direction, textAlign, writingMode } = getComputedStyle(el);
    return pseudo === '::before' && direction === 'ltr' && Array.from<string>(fromTheLeft).includes(textAlign) && writingMode === 'horizontal-tb' && el.clientWidth > 0 && el.clientHeight > 0;
  };
  const styled = (el: Element): string[] => pseudos.map((pseudo) => {
    const style = getComputedStyle(el, pseudo);
    if (el.matches(drawnBare) || !plainly.every(([property, value]) => value.test(style.getPropertyValue(property))) || (isCut(boxOf(el)) && !isAtTheLeft(el, pseudo))) return '';
    return [...style.content.matchAll(strings)].map(([, words = '']) => words).join('');
  });
  return elements.flatMap((el, at): Words[] => {
    const inField = shownIn(el);
    if (inField !== '') return [{ at, before: '', written: inField, after: '', where: el instanceof HTMLTextAreaElement && el.value !== '' ? 'text area' : 'field' }];
    const [before = '', after = ''] = styled(el);
    return `${before}${after}`.trim() !== '' && el instanceof HTMLElement ? [{ at, before, written: el.innerText, after, where: isCut(boxOf(el)) ? 'cut off' : 'stylesheet' }] : [];
  });
}

function isAdded(wanted: RegExp, { before, written, after }: Words): boolean {
  const [first, last] = [withoutEscapes(before), withoutEscapes(after)];
  return wanted.test(first) || wanted.test(last) || (wanted.test(first + written + last) && !wanted.test(written));
}

export async function unwritten(page: Page | Frame, text: string, places: Words['where'][]): Promise<{ locator: Locator; where: Words['where'] } | null> {
  const all = page.locator('body, body *');
  const wanted = new RegExp(anySpelling(text.trim()), 'iu');
  for (const found of await all.evaluateAll(wordsNotWritten, { ...PLACES, plainly: PLAINLY_SHOWN })) {
    const { at, where } = found;
    if (!places.includes(where) || !(['stylesheet', 'cut off'].includes(where) ? isAdded(wanted, found) : wanted.test(found.written))) continue;
    const locator = all.nth(at);
    if ((await locator.evaluateAll(windowsInSight, { ...SIGHT, text: '', measured: '*' }))[0]) return { locator, where };
  }
  return null;
}
