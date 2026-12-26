import type { Locator, Page } from 'playwright';
import { spelled } from './alike.ts';
import { firstLine } from './errors.ts';
import { TIMEOUT, until } from './page.ts';
import type { Said } from './said.ts';

const FOCUS_COMES = 1500;

export const EDITABLE = 'input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio], [type=file]), textarea, select, [contenteditable]';
const PICKERS: Record<string, string> = { date: '2026-12-31', time: '14:30', 'datetime-local': '2026-12-31T14:30', month: '2026-12', week: '2026-W53', color: '#ff8800', range: '5' };

const ROLES_WITH_TEXT_INSIDE = ['combobox', 'listbox', 'textbox'] as const;

export interface Field {
  locator: Locator;
  how: 'field' | 'placeholder' | 'beside' | (typeof ROLES_WITH_TEXT_INSIDE)[number];
}

export const LOOSE_LABEL = 'label:not(:has(input, select, textarea))';
export const RIGHT_AFTER = 'xpath=following-sibling::*[not(self::br)][1]/descendant-or-self::*';

const labelledAround = (page: Page, { name, exact }: Said): Field[] =>
  ROLES_WITH_TEXT_INSIDE.map((how) => ({ how, locator: page.getByRole(how, { name, exact }).and(page.locator(EDITABLE)) }));

export const fieldsNamed = (page: Page, said: Said): Field[] => [
  { how: 'field', locator: page.getByLabel(said.name, { exact: said.exact }).and(page.locator(EDITABLE)) },
  { how: 'placeholder', locator: page.getByPlaceholder(said.name, { exact: said.exact }) },
  ...labelledAround(page, said),
  { how: 'beside', locator: page.getByText(said.name, { exact: said.exact }).and(page.locator(LOOSE_LABEL)).locator(RIGHT_AFTER).and(page.locator(EDITABLE)) },
];

const LEADS_ELSEWHERE = ['button', 'link', 'label', 'text'];

export const isField = (how: string): boolean => !LEADS_ELSEWHERE.includes(how);

const SHOWN = 'input:not([type=password], [type=hidden], [type=checkbox], [type=radio]), textarea, select';

export async function fieldShows(page: Page, text: string): Promise<boolean> {
  const shown = await page.locator(SHOWN).filter({ visible: true }).evaluateAll((fields) => fields.map((field) => {
    if (field instanceof HTMLSelectElement) return field.selectedOptions[0]?.label ?? '';
    return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value || field.placeholder : '';
  }));
  return shown.some((words) => spelled(words).includes(spelled(text)));
}

export const FOCUSED = 'input:focus, select:focus';
export const SELECT_ALL = 'ControlOrMeta+a';

const exampleFor = async (field: Locator): Promise<string | undefined> =>
  PICKERS[await field.evaluate((el) => (el instanceof HTMLInputElement ? el.type : ''), undefined, { timeout: TIMEOUT })];

export const isPicker = async (field: Locator): Promise<boolean> => (await exampleFor(field)) !== undefined;

async function pick(target: Locator, value: string, { field, example }: { field: string; example: string }): Promise<void> {
  await target.fill(value, { timeout: TIMEOUT }).catch((error: unknown) => {
    throw firstLine(error).includes('Malformed value') ? new Error(`Expected a value like "${example}" for "${field}", not "${value}".`) : error;
  });
}

type Focus = 'field' | 'read-only' | 'none';

function focusOn(editable: string): Focus {
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  if (at instanceof HTMLIFrameElement || (at instanceof HTMLElement && at.isContentEditable)) return 'field';
  if (!at?.matches(editable)) return 'none';
  return at.matches('[readonly]') ? 'read-only' : 'field';
}

const focusNow = (page: Page): Promise<Focus> => page.evaluate(focusOn, EDITABLE).catch(() => 'none' as const);

async function waitForField(page: Page, field: string): Promise<void> {
  const ready = await until(async () => ((await focusNow(page)) === 'field' ? true : null), FOCUS_COMES);
  if (ready) return;
  if ((await focusNow(page)) === 'read-only') throw new Error(`Expected a field to type in, but "${field}" is read-only.`);
  throw new Error(`Expected a field to type in, but a click on "${field}" doesn't lead to one.`);
}

interface Entry {
  field: string;
  how: { force: boolean; timeout: number };
}

async function refuseWords(target: Locator, text: string, field: string): Promise<void> {
  const onlyNumbers = await target.evaluate((el) => el instanceof HTMLInputElement && el.type === 'number', undefined, { timeout: TIMEOUT });
  if (onlyNumbers && text !== '' && !/\d/.test(text)) throw new Error(`Expected a number for "${field}", not "${text}".`);
}

async function pickInstead(target: Locator, text: string, field: string): Promise<boolean> {
  if ((await optionsOf(target)) !== null) throw new Error(`Expected a field to type in, but "${field}" is a drop-down. Write: choose "${text}" from "${field}".`);
  await refuseWords(target, text, field);
  const example = await exampleFor(target);
  if (example === undefined) return false;
  await pick(target, text, { field, example });
  return true;
}

export async function typeInto(target: Locator, text: string, { field, how }: Entry): Promise<void> {
  if (await pickInstead(target, text, field)) return;
  const page = target.page();
  const { keyboard } = page;
  await target.click(how);
  await waitForField(page, field);
  const reached = page.locator(FOCUSED);
  if ((await reached.count()) === 1 && (await pickInstead(reached, text, field))) return;
  await keyboard.press(SELECT_ALL);
  if (text === '') await keyboard.press('Delete');
  else await keyboard.type(text, { delay: 60 });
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
  if (options === null) throw new Error(`Expected a drop-down, but "${field}" isn't one that a browser knows. If a click on "${field}" opens a list, write: click "${field}", and then click "${wanted}".`);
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
