import type { Locator } from 'playwright';
import type { State } from '../../format/criteria.ts';

export const CHOSEN = ['aria-selected', 'aria-checked', 'aria-pressed', 'aria-current'];
export const NOT_CHOSEN = ['', 'undefined', 'false', 'mixed'];
export const TICKED = 'input[type=checkbox], input[type=radio]';

const ROLES = ['button', 'link', 'tab', 'option', 'switch', 'checkbox', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'treeitem', 'textbox', 'searchbox', 'combobox', 'spinbutton', 'slider'];
const CONTROL = `button, a, input, select, textarea, option, ${ROLES.map((role) => `[role=${role}]`).join(', ')}`;

const RULES = {
  control: CONTROL,
  holds: { disabled: '[aria-disabled]', focused: 'summary, [contenteditable], [tabindex]', selected: CONTROL } satisfies Record<State, string>,
  disabled: ':is(button, input, select, textarea, option):disabled, [aria-disabled=true]',
  ticks: TICKED,
  chosen: CHOSEN,
  notChosen: NOT_CHOSEN,
};

export type Answer = 'yes' | 'no' | 'unknown';

function readStates(elements: Element[], { state, control, holds, disabled, ticks, chosen, notChosen }: typeof RULES & { state: State }): Answer[] {
  const canHave = `${control}, ${holds[state]}`;
  const nearest = (el: Element | null): Element | null => {
    const near = el?.closest(`${canHave}, label`) ?? null;
    return near instanceof HTMLLabelElement ? near.control ?? nearest(near.parentElement) : near;
  };
  const isOnlyAround = (box: Element, el: Element): boolean => {
    if (box.matches(control) || (state === 'focused' && box === el)) return false;
    return box.querySelector(canHave) !== null || (state === 'focused' && box.textContent?.trim() !== el.textContent?.trim());
  };
  const saysChosen = (el: Element, own: Element | null): Element | null => {
    const holder = (own ?? el).closest(chosen.map((name) => `[${name}]`).join(', '));
    const [all, part] = [holder, own].map((one) => (one?.textContent ?? '').replace(/\s+/g, ''));
    return !own || own === holder || all === part ? holder : null;
  };
  const holderOf = (el: Element): Element | null => {
    const near = nearest(el);
    return near && isOnlyAround(near, el) ? null : near;
  };
  const isChosen = (el: Element, own: Element | null): Answer => {
    if (own instanceof HTMLInputElement && own.matches(ticks)) return own.checked && !own.indeterminate ? 'yes' : 'no';
    const holder = saysChosen(el, own);
    if (!holder) return 'unknown';
    return chosen.some((name) => !notChosen.includes(holder.getAttribute(name) ?? '')) ? 'yes' : 'no';
  };
  return elements.map((el) => {
    const own = holderOf(el);
    if (state === 'selected') return isChosen(el, own);
    if (!own) return 'unknown';
    return (state === 'focused' ? own.matches(':focus') : own.closest(disabled)) ? 'yes' : 'no';
  });
}

export const statesOf = (found: Locator, state: State): Promise<Answer[]> => found.evaluateAll(readStates, { ...RULES, state });

function readChoices(elements: Element[], wanted: RegExp): Answer[] {
  return elements.map((el) => {
    const options = el instanceof HTMLSelectElement ? [...el.options].filter(({ label }) => wanted.test(label.trim())) : [];
    if (options.length === 0) return 'unknown';
    return options.some(({ selected }) => selected) ? 'yes' : 'no';
  });
}

export const choicesOf = (dropDowns: Locator, wanted: RegExp): Promise<Answer[]> => dropDowns.evaluateAll(readChoices, wanted);

export const CANNOT_TELL: Record<State, string> = {
  disabled: "it isn't a button, a field or another control that can be disabled",
  selected: "nothing there says whether it is selected, such as a checkbox or aria-selected",
  focused: "it isn't a field, a button or something else that can have the focus",
};
