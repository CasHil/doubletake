import type { Frame, Locator, Page } from 'playwright';
import { spelled } from './alike.ts';
import { SIGHT, windowsInSight } from './sight.ts';

const PLACES = { typed: ['text', 'search', 'email', 'url', 'tel', 'number', 'textarea'], pseudos: ['::before', '::after'], drawnBare: 'input, select, textarea, img, br, video, audio, canvas, iframe, frame, object, embed' } as const;

const NONE = /^none$/;
const UNMOVED = /^(auto|0px)$/;
const NOT_NEGATIVE = /^(?!-)/;

const PLAINLY_SHOWN: [property: string, value: RegExp][] = [
  ['display', /^(?!none$)/], ['visibility', /^visible$/], ['opacity', /^(?!0$)/], ['position', /^(static|relative)$/], ['overflow', /^visible$/], ['font-size', /^(?![0-3](\.|px))/], ['color', /^(?!rgba\(.*, 0\)$)/], ['clip', /^auto$/], ['text-indent', NOT_NEGATIVE],
  ...['transform', 'translate', 'scale', 'clip-path', 'filter', 'mask-image'].map((property): [string, RegExp] => [property, NONE]),
  ...['top', 'right', 'bottom', 'left'].map((side): [string, RegExp] => [side, UNMOVED]),
  ...['top', 'right', 'bottom', 'left'].map((side): [string, RegExp] => [`margin-${side}`, NOT_NEGATIVE]),
];

interface Words {
  at: number;
  words: string;
  written: string;
  where: 'field' | 'stylesheet';
}

function wordsNotWritten(elements: Element[], { typed, pseudos, drawnBare, plainly }: typeof PLACES & { plainly: typeof PLAINLY_SHOWN }): Words[] {
  const shownIn = (el: Element): string => {
    if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.label ?? '';
    const isTyped = (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && Array.from<string>(typed).includes(el.type);
    return isTyped ? el.value || el.placeholder : '';
  };
  const styled = (el: Element): string[] => pseudos.map((pseudo) => {
    const style = getComputedStyle(el, pseudo);
    const cutsOff = ['hidden', 'clip'].includes(getComputedStyle(el).overflowY) && (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight);
    if (el.matches(drawnBare) || cutsOff || !plainly.every(([property, value]) => value.test(style.getPropertyValue(property)))) return '';
    return [...style.content.matchAll(/(?<!\/ )"((?:[^"\\]|\\.)*)"/g)].map(([, words = '']) => words.replace(/\\(.)/g, '$1')).join('');
  });
  return elements.flatMap((el, at): Words[] => {
    const inField = shownIn(el);
    if (inField !== '') return [{ at, words: inField, written: '', where: 'field' }];
    const [before = '', after = ''] = styled(el);
    if (`${before}${after}`.trim() === '' || !(el instanceof HTMLElement)) return [];
    return [{ at, words: before + el.innerText + after, written: el.innerText, where: 'stylesheet' }];
  });
}

export async function unwritten(page: Page | Frame, text: string, places: Words['where'][]): Promise<{ locator: Locator; where: Words['where'] } | null> {
  const all = page.locator('body, body *');
  const wanted = spelled(text);
  for (const { at, words, written, where } of await all.evaluateAll(wordsNotWritten, { ...PLACES, plainly: PLAINLY_SHOWN })) {
    if (!places.includes(where) || !spelled(words).includes(wanted) || spelled(written).includes(wanted)) continue;
    const locator = all.nth(at);
    if ((await locator.evaluateAll(windowsInSight, { ...SIGHT, text: '', measured: '*' }))[0]) return { locator, where };
  }
  return null;
}
