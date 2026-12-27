import type { Frame, Locator, Page } from 'playwright';
import { anySpelling } from './alike.ts';
import { SIGHT, windowsInSight } from './sight.ts';

const FIELDS = { typed: ['text', 'search', 'email', 'url', 'tel', 'number', 'textarea'], dotted: 'password' } as const;

interface Words {
  at: number;
  words: string;
  where: 'field' | 'text area';
}

function wordsInFields(elements: Element[], { typed, dotted }: typeof FIELDS): Words[] {
  const shownIn = (el: Element): string => {
    if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.label ?? '';
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return '';
    if (el.type === dotted) return el.value === '' ? el.placeholder : '';
    return Array.from<string>(typed).includes(el.type) ? el.value || el.placeholder : '';
  };
  return elements.map((el, at) => ({ at, words: shownIn(el), where: el instanceof HTMLTextAreaElement && el.value !== '' ? 'text area' : 'field' }));
}

export async function unwritten(page: Page | Frame, text: string, places: Words['where'][]): Promise<{ locator: Locator; where: Words['where'] } | null> {
  const all = page.locator('input, textarea, select');
  const wanted = new RegExp(anySpelling(text.trim()), 'iu');
  for (const { at, words, where } of await all.evaluateAll(wordsInFields, FIELDS)) {
    if (!places.includes(where) || !wanted.test(words)) continue;
    const locator = all.nth(at);
    if ((await locator.evaluateAll(windowsInSight, { ...SIGHT, text: '', measured: '*' }))[0]) return { locator, where };
  }
  return null;
}
