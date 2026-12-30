import type { Locator, Page } from 'playwright';
import { firstLine } from '../errors.ts';
import { click, onceLoaded, patiently, TIMEOUT } from '../browser/page.ts';
import type { NameForm } from './name-forms.ts';
import type { Area } from './area.ts';

const FOCUS_COMES = 1500;

export const EDITABLE = 'input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio], [type=file]), textarea, select, [contenteditable]';
const PICKERS: Record<string, string> = { date: '2026-12-31', time: '14:30', 'datetime-local': '2026-12-31T14:30', month: '2026-12', week: '2026-W53', color: '#ff8800', range: '5' };

const ROLES_WITH_TEXT_INSIDE = ['combobox', 'listbox', 'textbox'] as const;

export interface Field {
  locator: Locator;
  how: 'field' | 'placeholder' | 'after label' | 'after field' | (typeof ROLES_WITH_TEXT_INSIDE)[number];
}

const labelledAround = (page: Area, { name, exact }: NameForm): Field[] =>
  ROLES_WITH_TEXT_INSIDE.map((how) => ({ how, locator: page.getByRole(how, { name, exact }).and(page.locator(EDITABLE)) }));

const NO_FIELD = ['hidden', 'button', 'submit', 'reset', 'image', 'checkbox', 'radio', 'file'].map((type) => `@type="${type}"`).join(' or ');
const TAKES_A_LABEL = 'self::input or self::select or self::textarea or self::button';
const IS_LOOSE = `self::*[not(@for = //*[${TAKES_A_LABEL}]/@id or .//*[${TAKES_A_LABEL}])]`;
const HAS_NO_NAME = `not(@aria-label or @aria-labelledby or @title or (${TAKES_A_LABEL}) and @id = //label/@for)`;
const FIELD = `descendant-or-self::*[self::input[not(${NO_FIELD})] or self::select or self::textarea or @contenteditable]`;

export const RIGHT_AFTER = 'following-sibling::*[not(self::br)][1]';
const ONLY_FIELD_AFTER = `xpath=${IS_LOOSE}/${RIGHT_AFTER}[not(descendant-or-self::label) and count(${FIELD}) = 1]/${FIELD}[${HAS_NO_NAME}]`;
const DROP_DOWN_AFTER = `xpath=${RIGHT_AFTER}[self::select and ${HAS_NO_NAME}]`;

const afterLabel = (page: Area, whole: RegExp): Field => ({ how: 'after label', locator: page.locator('label').filter({ hasText: whole }).locator(ONLY_FIELD_AFTER) });
const afterField = (page: Area, { name, exact }: NameForm): Field => ({ how: 'after field', locator: page.getByLabel(name, { exact }).and(page.locator(EDITABLE)).locator(DROP_DOWN_AFTER) });

export const fieldsNamed = (page: Area, form: NameForm): Field[] => [
  { how: 'field', locator: page.getByLabel(form.name, { exact: form.exact }).and(page.locator(EDITABLE)) },
  { how: 'placeholder', locator: page.getByPlaceholder(form.name, { exact: form.exact }) },
  ...labelledAround(page, form),
  ...(form.whole ? [afterLabel(page, form.whole)] : []),
];

export const dropDownsNamed = (page: Area, form: NameForm): Field[] => (form.whole ? [
  ...fieldsNamed(page, form).map(({ how, locator }) => ({ how, locator: locator.and(page.locator('select')) })),
  afterField(page, form),
] : []);

const LEADS_ELSEWHERE = ['button', 'link', 'label', 'text', 'title'];

export const isField = (how: string): boolean => !LEADS_ELSEWHERE.includes(how);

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
  const ready = await onceLoaded(page, async () => ((await focusNow(page)) === 'field' ? true : null), FOCUS_COMES);
  if (ready) return;
  if ((await focusNow(page)) === 'read-only') throw new Error(`Expected a field to type in, but "${field}" is read-only.`);
  throw new Error(`Expected a field to type in, but a click on "${field}" doesn't lead to one.`);
}

export type Press = (by: (how: { force: boolean; timeout: number }) => Promise<void>) => Promise<void>;

interface Entry {
  field: string;
  press: Press;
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

export async function typeInto(target: Locator, text: string, { field, press }: Entry): Promise<void> {
  const page = target.page();
  const { keyboard } = page;
  if (await patiently(page, () => pickInstead(target, text, field))) return;
  await press((how) => click(target, how));
  await waitForField(page, field);
  const reached = page.locator(FOCUSED);
  if ((await reached.count()) === 1 && (await patiently(page, () => pickInstead(reached, text, field)))) return;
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
