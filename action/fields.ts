import type { Locator, Page } from 'playwright';
import { firstLine } from './errors.ts';
import { TIMEOUT } from './page.ts';
import type { Said } from './said.ts';

const EDITABLE = 'input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio]), textarea, select, [contenteditable]';
const PICKERS: Record<string, string> = { date: '2026-12-31', time: '14:30', 'datetime-local': '2026-12-31T14:30', month: '2026-12', week: '2026-W53' };

export interface Field {
  locator: Locator;
  how: 'label' | 'placeholder';
}

export const fieldsNamed = (page: Page, { name, exact }: Said): Field[] => [
  { how: 'label', locator: page.getByLabel(name, { exact }).and(page.locator(EDITABLE)) },
  { how: 'placeholder', locator: page.getByPlaceholder(name, { exact }) },
];

const SHOWN = 'input:not([type=password], [type=hidden], [type=checkbox], [type=radio]), textarea, select';

const squeezed = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

export async function fieldShows(page: Page, text: string): Promise<boolean> {
  const shown = await page.locator(SHOWN).filter({ visible: true }).evaluateAll((fields) => fields.map((field) => {
    if (field instanceof HTMLSelectElement) return field.selectedOptions[0]?.label ?? '';
    return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value || field.placeholder : '';
  }));
  return shown.some((words) => squeezed(words).includes(squeezed(text)));
}

export type Kind = 'filled' | 'picker' | 'drop-down' | 'other';

export async function kindOf(locator: Locator): Promise<{ kind: Kind; example: string }> {
  const { tag, type, filled } = await locator.evaluate((el) => {
    const typed = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
    return { tag: el.tagName, type: el instanceof HTMLInputElement ? el.type : '', filled: typed ? el.value !== '' : el instanceof HTMLElement && el.isContentEditable && el.innerText.trim() !== '' };
  }, undefined, { timeout: TIMEOUT });
  const example = PICKERS[type] ?? '';
  if (example !== '') return { kind: 'picker', example };
  if (tag === 'SELECT') return { kind: 'drop-down', example };
  return { kind: filled ? 'filled' : 'other', example };
}

export async function typeInto(target: Locator, text: string, field: string): Promise<void> {
  const { kind, example } = await kindOf(target);
  if (kind === 'drop-down') throw new Error(`Expected a field to type in, but "${field}" is a drop-down. Write: choose "${text}" from "${field}".`);
  if (kind === 'picker') {
    await target.fill(text, { timeout: TIMEOUT }).catch((error: unknown) => {
      throw firstLine(error).includes('Malformed value') ? new Error(`Expected a value like "${example}" for "${field}", not "${text}".`) : error;
    });
    return;
  }
  await target.click({ timeout: TIMEOUT });
  if (kind === 'filled') await target.fill('', { timeout: TIMEOUT });
  await target.pressSequentially(text, { delay: 60, timeout: TIMEOUT + text.length * 100 });
}

const optionsOf = (target: Locator): Promise<string[] | null> =>
  target.evaluate((el) => (el instanceof HTMLSelectElement ? [...el.options].map(({ label }) => label.trim()) : null), undefined, { timeout: TIMEOUT });

export async function offers(target: Locator, option: string): Promise<boolean> {
  const options = await optionsOf(target).catch((): string[] => []);
  return options?.includes(option) ?? true;
}

export async function chooseFrom(target: Locator, option: string, field: string): Promise<void> {
  const options = await optionsOf(target);
  if (options === null) throw new Error(`Expected a drop-down, but "${field}" is built another way. Click "${field}", and then click "${option}".`);
  if (!options.includes(option)) throw new Error(`Expected "${option}" in "${field}", but it ${options.length === 0 ? 'has no options' : `only has ${options.map((name) => `"${name}"`).join(', ')}`}.`);
  await target.selectOption({ label: option }, { timeout: TIMEOUT });
}
