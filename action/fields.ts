import type { Locator, Page } from 'playwright';
import { firstLine } from './errors.ts';
import { TIMEOUT, until } from './page.ts';

const FOCUS_COMES = 1500;

export const EDITABLE = 'input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio]), textarea, select, [contenteditable]';
const PICKERS: Record<string, string> = { date: '2026-12-31', time: '14:30', 'datetime-local': '2026-12-31T14:30', month: '2026-12', week: '2026-W53', color: '#ff8800', range: '5' };

const ROLES_WITH_TEXT_INSIDE = ['combobox', 'listbox', 'textbox'] as const;

export interface Field {
  locator: Locator;
  how: 'field' | 'placeholder' | (typeof ROLES_WITH_TEXT_INSIDE)[number];
}

const labelledAround = (page: Page, text: string): Field[] =>
  ROLES_WITH_TEXT_INSIDE.map((how) => ({ how, locator: page.getByRole(how, { name: text, exact: true }).and(page.locator(EDITABLE)) }));

export const fieldsNamed = (page: Page, text: string, exact: boolean): Field[] => [
  { how: 'field', locator: page.getByLabel(text, { exact }).and(page.locator(EDITABLE)) },
  { how: 'placeholder', locator: page.getByPlaceholder(text, { exact }) },
  ...(exact ? labelledAround(page, text) : []),
];

const LEADS_ELSEWHERE = ['button', 'link', 'label', 'text'];

export const isField = (how: string): boolean => !LEADS_ELSEWHERE.includes(how);

export const SELECT_ALL = 'ControlOrMeta+a';

const exampleFor = async (field: Locator): Promise<string | undefined> =>
  PICKERS[await field.evaluate((el) => (el instanceof HTMLInputElement ? el.type : ''), undefined, { timeout: TIMEOUT })];

export const isPicker = async (field: Locator): Promise<boolean> => (await exampleFor(field)) !== undefined;

async function pick(target: Locator, value: string, { field, example }: { field: string; example: string }): Promise<void> {
  await target.fill(value, { timeout: TIMEOUT }).catch((error: unknown) => {
    throw firstLine(error).includes('Malformed value') ? new Error(`Expected a value like "${example}" for "${field}", not "${value}".`) : error;
  });
}

type Focus = { kind: 'field' | 'read-only' | 'none' | 'drop-down' } | { kind: 'picker'; example: string };

function focusOn({ editable, pickers }: { editable: string; pickers: Record<string, string> }): Focus {
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  if (at instanceof HTMLIFrameElement || (at instanceof HTMLElement && at.isContentEditable)) return { kind: 'field' };
  if (!at?.matches(editable)) return { kind: 'none' };
  if (at instanceof HTMLSelectElement) return { kind: 'drop-down' };
  const example = at instanceof HTMLInputElement ? pickers[at.type] : undefined;
  if (example !== undefined) return { kind: 'picker', example };
  return { kind: at.matches(':read-only') ? 'read-only' : 'field' };
}

const focusNow = (page: Page): Promise<Focus> => page.evaluate(focusOn, { editable: EDITABLE, pickers: PICKERS }).catch((): Focus => ({ kind: 'none' }));

async function waitForField(page: Page, field: string, text: string): Promise<Focus> {
  const ready = await until(async () => {
    const focus = await focusNow(page);
    return focus.kind === 'none' || focus.kind === 'read-only' ? null : focus;
  }, FOCUS_COMES);
  if (ready?.kind === 'drop-down') throw new Error(dropDown(field, text));
  if (ready) return ready;
  if ((await focusNow(page)).kind === 'read-only') throw new Error(`Expected a field to type in, but "${field}" is read-only.`);
  throw new Error(`Expected a field to type in, but a click on "${field}" doesn't lead to one.`);
}

const dropDown = (field: string, text: string): string => `Expected a field to type in, but "${field}" is a drop-down. Write: choose "${text}" from "${field}".`;

export type Typed = 'keys' | 'fill';

async function typeOver(target: Locator, text: string, field: string): Promise<Typed> {
  const page = target.page();
  const { keyboard } = page;
  await target.click({ timeout: TIMEOUT });
  const focus = await waitForField(page, field, text);
  if (focus.kind === 'picker') {
    await pick(page.locator(':focus'), text, { field, example: focus.example });
    return 'fill';
  }
  await keyboard.press(SELECT_ALL);
  if (text === '') await keyboard.press('Delete');
  else await keyboard.type(text, { delay: 60 });
  return 'keys';
}

export async function typeInto(target: Locator, text: string, field: string): Promise<Typed> {
  if ((await optionsOf(target)) !== null) throw new Error(dropDown(field, text));
  const example = await exampleFor(target);
  if (example === undefined) return typeOver(target, text, field);
  await pick(target, text, { field, example });
  return 'fill';
}

interface Option {
  index: number;
  label: string;
  off: boolean;
  hidden: boolean;
}

const optionsOf = (target: Locator): Promise<Option[] | null> =>
  target.evaluate((el) => (el instanceof HTMLSelectElement ? [...el.options].map((option) => ({ index: option.index, label: option.label.trim(), off: option.matches(':disabled'), hidden: option.hidden })) : null), undefined, { timeout: TIMEOUT });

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
