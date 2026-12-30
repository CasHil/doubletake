import type { Locator } from 'playwright';
import type { State } from '../../format/criteria.ts';
import { CONTROLS } from './clickable.ts';
import { EDITABLE } from './fields.ts';

const RULES = {
  control: `${CONTROLS}, ${EDITABLE}, input, [aria-disabled], [tabindex]`,
  disabled: ':is(button, input, select, textarea, option):disabled, [aria-disabled=true]',
  ticks: 'input[type=checkbox], input[type=radio]',
  chosen: ['aria-selected', 'aria-checked', 'aria-pressed', 'aria-current'],
} as const;

export type Answer = 'yes' | 'no' | 'unknown';

function readStates(elements: Element[], { state, control, disabled, ticks, chosen }: typeof RULES & { state: State }): Answer[] {
  const belongsTo = (el: Element): Element | null => {
    const label = el.closest('label');
    return label?.control ?? el.closest(control);
  };
  const hasFocus = (el: Element): boolean => (belongsTo(el) ?? el).matches(':focus');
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
    return chosen.some((name) => ![null, 'false', 'mixed'].includes(holder.getAttribute(name))) ? 'yes' : 'no';
  };
  return elements.map((el) => {
    if (state === 'focused') return hasFocus(el) ? 'yes' : 'no';
    if (state === 'selected') return isChosen(el);
    const own = belongsTo(el);
    if (!own) return 'unknown';
    return own.closest(disabled) ? 'yes' : 'no';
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
  focused: "it can't have the focus",
};
