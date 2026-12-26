import type { Frame, Locator, Page } from 'playwright';
import { spelled } from './alike.ts';
import { SIGHT, windowsInSight } from './sight.ts';

const PLACES = { typed: ['text', 'search', 'email', 'url', 'tel', 'number', 'textarea'], pseudos: ['::before', '::after'] } as const;

interface Words {
  at: number;
  words: string;
  written: string;
  where: 'field' | 'stylesheet';
}

function wordsNotWritten(elements: Element[], { typed, pseudos }: typeof PLACES): Words[] {
  const shownIn = (el: Element): string => {
    if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.label ?? '';
    const isTyped = (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && Array.from<string>(typed).includes(el.type);
    return isTyped ? el.value || el.placeholder : '';
  };
  const styled = (el: Element): string[] => pseudos.map((pseudo) => {
    const { content, display, visibility, opacity } = getComputedStyle(el, pseudo);
    if (display === 'none' || visibility !== 'visible' || Number(opacity) === 0) return '';
    return [...content.matchAll(/(?<!\/ )"((?:[^"\\]|\\.)*)"/g)].map(([, words = '']) => words.replace(/\\(.)/g, '$1')).join('');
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
  for (const { at, words, written, where } of await all.evaluateAll(wordsNotWritten, PLACES)) {
    if (!places.includes(where) || !spelled(words).includes(wanted) || spelled(written).includes(wanted)) continue;
    const locator = all.nth(at);
    if ((await locator.evaluateAll(windowsInSight, { ...SIGHT, text: '', measured: '*' }))[0]) return { locator, where };
  }
  return null;
}
