import type { Locator } from 'playwright';
import type { State } from '../../format/criteria.ts';
import { CONTROLS } from './clickable.ts';
import { EDITABLE } from './fields.ts';

export const CHOSEN = ['aria-selected', 'aria-checked', 'aria-pressed', 'aria-current'];
export const NOT_CHOSEN = ['', 'undefined', 'false', 'mixed'];

const RULES = {
  control: `${CONTROLS}, ${EDITABLE}, input, [aria-disabled]`,
  focusable: '[tabindex]',
  disabled: ':is(button, input, select, textarea, option):disabled, [aria-disabled=true]',
  ticks: 'input[type=checkbox], input[type=radio]',
  chosen: CHOSEN,
  notChosen: NOT_CHOSEN,
} as const;

export type Answer = 'yes' | 'no' | 'unknown';

function readStates(elements: Element[], { state, control, focusable, disabled, ticks, chosen, notChosen }: typeof RULES & { state: State }): Answer[] {
  const holdsOnly = (box: Element, el: Element): boolean => box === el || (box.textContent?.trim() === el.textContent?.trim() && !box.querySelector(control));
  const belongsTo = (el: Element): Element | null => {
    const label = el.closest('label');
    const near = el.closest(`${control}, ${focusable}`);
    return label?.control ?? (near && (near.matches(control) || holdsOnly(near, el)) ? near : el.closest(control));
  };
  const holderOf = (el: Element, own: Element | null): Element | null => {
    const holder = (own ?? el).closest(chosen.map((name) => `[${name}]`).join(', '));
    const [all, part] = [holder, own].map((one) => (one?.textContent ?? '').replace(/\s+/g, ''));
    return !own || holder === own || all === part ? holder : null;
  };
  const isChosen = (el: Element): Answer => {
    const own = belongsTo(el);
    if (own instanceof HTMLInputElement && own.matches(ticks)) return own.checked && !own.indeterminate ? 'yes' : 'no';
    const holder = holderOf(el, own);
    if (!holder) return 'unknown';
    return chosen.some((name) => !notChosen.includes(holder.getAttribute(name) ?? '')) ? 'yes' : 'no';
  };
  return elements.map((el) => {
    if (state === 'selected') return isChosen(el);
    const own = belongsTo(el);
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
