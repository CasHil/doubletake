import type { Page } from 'playwright';
import type { Text } from '../compare/moving-parts.ts';

function wordsOf(): Text[] {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const words: Text[] = [];
  while (walker.nextNode()) {
    const { currentNode: node } = walker;
    if (node.parentElement?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) !== true) continue;
    for (const { 0: text, index } of (node.textContent ?? '').matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + text.length);
      const { left, top, right, bottom } = range.getBoundingClientRect();
      words.push({ text, left: left + scrollX, top: top + scrollY, right: right + scrollX, bottom: bottom + scrollY });
    }
  }
  return words;
}

function fieldsOf(): Text[] {
  const fields = [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input:not([type=password]), select, textarea')];
  return fields.filter((field) => field.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map((field) => {
    const { left, top, right, bottom } = field.getBoundingClientRect();
    const text = field instanceof HTMLSelectElement ? field.selectedOptions[0]?.text : field.value || field.placeholder;
    return { text: text ?? '', left: left + scrollX, top: top + scrollY, right: right + scrollX, bottom: bottom + scrollY };
  });
}

export async function wordsOn(tab: Page): Promise<Text[]> {
  const found = [...await tab.evaluate(wordsOf), ...await tab.evaluate(fieldsOf)];
  return found.filter(({ left, top, right, bottom }) => right > left && bottom > top);
}
