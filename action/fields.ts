import type { Locator, Page } from 'playwright';
import { firstLine } from './errors.ts';
import { TIMEOUT } from './page.ts';
import type { Said } from './said.ts';

export const EDITABLE = 'input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio]), textarea, select, [contenteditable]';
const PICKERS: Record<string, string> = { date: '2026-12-31', time: '14:30', 'datetime-local': '2026-12-31T14:30', month: '2026-12', week: '2026-W53', color: '#ff8800', range: '5' };

export interface Field {
  locator: Locator;
  how: 'field' | 'placeholder';
}

export const fieldsNamed = (page: Page, { name, exact }: Said): Field[] => [
  { how: 'field', locator: page.getByLabel(name, { exact }).and(page.locator(EDITABLE)) },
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

export const SELECT_ALL = 'ControlOrMeta+a';

const exampleFor = async (field: Locator): Promise<string | undefined> =>
  PICKERS[await field.evaluate((el) => (el instanceof HTMLInputElement ? el.type : ''), undefined, { timeout: TIMEOUT })];

export const isPicker = async (field: Locator): Promise<boolean> => (await exampleFor(field)) !== undefined;

async function pick(target: Locator, value: string, { field, example }: { field: string; example: string }): Promise<void> {
  await target.fill(value, { timeout: TIMEOUT }).catch((error: unknown) => {
    throw firstLine(error).includes('Malformed value') ? new Error(`Expected a value like "${example}" for "${field}", not "${value}".`) : error;
  });
}

async function typeOver(target: Locator, text: string): Promise<void> {
  const { keyboard } = target.page();
  await target.click({ timeout: TIMEOUT });
  await keyboard.press(SELECT_ALL);
  if (text === '') await keyboard.press('Delete');
  else await keyboard.type(text, { delay: 60 });
}

export async function typeInto(target: Locator, text: string, field: string): Promise<void> {
  if ((await optionsOf(target)) !== null) throw new Error(`Expected a field to type in, but "${field}" is a drop-down. Write: choose "${text}" from "${field}".`);
  const example = await exampleFor(target);
  await (example === undefined ? typeOver(target, text) : pick(target, text, { field, example }));
}

interface Option {
  index: number;
  label: string;
  off: boolean;
  hidden: boolean;
}

const optionsOf = (target: Locator): Promise<Option[] | null> =>
  target.evaluate((el) => (el instanceof HTMLSelectElement ? [...el.options].map((option) => ({ index: option.index, label: option.label.trim(), off: option.matches(':disabled'), hidden: option.hidden })) : null), undefined, { timeout: TIMEOUT });

export const BESIDE = ['xpath=..', 'select'] as const;

export const besideOf = (field: Locator): Locator => field.locator(BESIDE[0]).locator(BESIDE[1]);

export const isDropDown = async (field: Locator): Promise<boolean> => (await optionsOf(field).catch(() => null)) !== null;

export async function offers(target: Locator, wanted: string): Promise<boolean> {
  const options = await optionsOf(target).catch((): Option[] => []);
  return options?.some(({ label, off, hidden }) => label === wanted && !off && !hidden) ?? true;
}

type Choice = { label: string } | { index: number };

export async function choiceIn(target: Locator, wanted: string, field: string): Promise<Choice> {
  const options = await optionsOf(target);
  if (options === null) throw new Error(`Expected a drop-down, but "${field}" is built another way. Click "${field}", and then click "${wanted}".`);
  const shown = options.filter(({ hidden }) => !hidden);
  const named = shown.filter(({ label }) => label === wanted);
  if (named.length === 0) throw new Error(`Expected "${wanted}" in "${field}", but it ${shown.length === 0 ? 'has no options' : `only has ${shown.map(({ label }) => `"${label}"`).join(', ')}`}.`);
  const free = named.find(({ off }) => !off);
  if (!free) throw new Error(`Expected to choose "${wanted}" from "${field}", but that option is disabled.`);
  return options.filter(({ label }) => label === wanted).length === 1 ? { label: wanted } : { index: free.index };
}

export async function chooseFrom(target: Locator, wanted: string, field: string): Promise<void> {
  await target.selectOption(await choiceIn(target, wanted, field), { timeout: TIMEOUT });
}
