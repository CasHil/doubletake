import type { Locator, Page } from 'playwright';
import { firstLine } from './errors.ts';
import { TIMEOUT, until } from './page.ts';

const FOCUS_COMES = 1500;

export const EDITABLE = 'input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio]), textarea, select, [contenteditable]';
const PICKERS: Record<string, string> = { date: '2026-12-31', time: '14:30', 'datetime-local': '2026-12-31T14:30', month: '2026-12', week: '2026-W53', color: '#ff8800', range: '5' };

export interface Field {
  locator: Locator;
  how: 'field' | 'placeholder';
}

const NAMED_MARK = 'data-doubletake-named';

function markNamed([text, mark, editable]: readonly [string, string, string]): void {
  const squash = (words: string | null): string => (words ?? '').replace(/\s+/g, ' ').trim();
  for (const old of document.querySelectorAll(`[${mark}]`)) old.removeAttribute(mark);
  for (const el of document.querySelectorAll(editable)) {
    const labels = el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement ? [...el.labels] : [];
    const named = labels.some((label) => {
      const copy = label.cloneNode(true) as HTMLElement;
      for (const inner of copy.querySelectorAll(editable)) inner.remove();
      return squash(copy.textContent) === squash(text);
    });
    if (named) el.setAttribute(mark, '');
  }
}

/** Marks the fields whose own label text, without the options or text inside them, is exactly `text`. */
export const markNamedFields = (page: Page, text: string): Promise<void> => page.evaluate(markNamed, [text, NAMED_MARK, EDITABLE] as const).catch(() => undefined);

export const fieldsNamed = (page: Page, text: string, exact: boolean): Field[] => [
  ...(exact ? [{ how: 'field' as const, locator: page.locator(`[${NAMED_MARK}]`) }] : []),
  { how: 'field', locator: page.getByLabel(text, { exact }).and(page.locator(EDITABLE)) },
  { how: 'placeholder', locator: page.getByPlaceholder(text, { exact }) },
];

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
  return at.matches(':read-only:not(select)') ? 'read-only' : 'field';
}

const focusNow = (page: Page): Promise<Focus> => page.evaluate(focusOn, EDITABLE).catch(() => 'none' as const);

async function waitForField(page: Page, field: string): Promise<void> {
  const ready = await until(async () => ((await focusNow(page)) === 'field' ? true : null), FOCUS_COMES);
  if (ready) return;
  if ((await focusNow(page)) === 'read-only') throw new Error(`Expected a field to type in, but "${field}" is read-only.`);
  throw new Error(`Expected a field to type in, but a click on "${field}" doesn't lead to one.`);
}

async function typeOver(target: Locator, text: string, field: string): Promise<void> {
  const page = target.page();
  const { keyboard } = page;
  await target.click({ timeout: TIMEOUT });
  await waitForField(page, field);
  await keyboard.press(SELECT_ALL);
  if (text === '') await keyboard.press('Delete');
  else await keyboard.type(text, { delay: 60 });
}

export async function typeInto(target: Locator, text: string, field: string): Promise<void> {
  if ((await optionsOf(target)) !== null) throw new Error(`Expected a field to type in, but "${field}" is a drop-down. Write: choose "${text}" from "${field}".`);
  const example = await exampleFor(target);
  await (example === undefined ? typeOver(target, text, field) : pick(target, text, { field, example }));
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
