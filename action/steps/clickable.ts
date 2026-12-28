import type { Locator } from 'playwright';
import { EDITABLE } from './fields.ts';

export const CLICK_RULES = { button: 'button, [role=button], a, [role=link]', control: 'button, a, input, select, textarea, summary, option, [role], [tabindex]', whole: 'summary, label', editable: EDITABLE, most: 20, direct: false, avoid: 'nothing' };
export const BUTTONS_AND_LINKS = ':is(button, a[href], [role=button], [role=link], input[type=button], input[type=submit], input[type=reset], input[type=image])';
const PRESSES = 'a click presses a button or a link';

export const CONTROLS = `button, a, input, summary, option, label, ${['button', 'link', 'tab', 'option', 'switch', 'checkbox', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'treeitem'].map((role) => `[role=${role}]`).join(', ')}`;

export function whyNotClickable(elements: Element[], { button, control, whole, editable, most, direct, avoid, presses }: typeof CLICK_RULES & { presses?: string }): (string | null)[] {
  const lineage = (el: Element | null): Element[] => {
    if (!el) return [];
    const root = el.getRootNode();
    return [el, ...lineage(el.assignedSlot ?? el.parentElement ?? (root instanceof ShadowRoot ? root.host : null))];
  };
  const deepest = (x: number, y: number, root: Document | ShadowRoot = document): Element | null => {
    const hit = root.elementFromPoint(x, y);
    return hit?.shadowRoot && hit.shadowRoot !== root ? deepest(x, y, hit.shadowRoot) ?? hit : hit;
  };
  const passesItOn = (around: Element | null, hit: Element, wanted: Element | null): boolean => {
    const isOther = (part: Element | null): boolean => part !== null && part !== around && around?.contains(part) === true && !(around instanceof HTMLLabelElement && around.control === part);
    return around?.contains(hit) === true && !isOther(wanted) && !isOther(hit.closest(button));
  };
  const takes = (el: Element, hit: Element): boolean => {
    if (lineage(hit).includes(el.closest(button) ?? el)) return true;
    if (direct) return false;
    const letsThrough = getComputedStyle(el).pointerEvents === 'none';
    const part = el.closest(control);
    const goesThrough = letsThrough && (!part || lineage(hit).includes(part)) && hit.closest(editable) !== null;
    return goesThrough || passesItOn(el.closest(whole), hit, el.closest(letsThrough ? control : button));
  };
  const slotsOf = (hit: Element): Element[] => [...hit.childNodes].flatMap((node) => (node instanceof Text ? lineage(node.assignedSlot) : []));
  const activates = (hit: Element): boolean => [...lineage(hit), ...slotsOf(hit)].some((at) => at.matches(avoid) || (at instanceof HTMLLabelElement && at.control?.matches(avoid) === true));
  return elements.slice(0, most).map((el) => {
    const before = lineage(el).map((box) => ({ box, left: box.scrollLeft, top: box.scrollTop }));
    el.scrollIntoView({ behavior: 'instant', block: 'center' });
    const box = [...el.getClientRects()].find(({ width, height }) => width > 0 && height > 0);
    const hit = box ? deepest(box.x + box.width / 2, box.y + box.height / 2) : null;
    for (const { box: scrolled, left, top } of before) scrolled.scrollTo({ left, top, behavior: 'instant' });
    if (!hit) return 'it is outside the screen';
    if (presses !== undefined && takes(el, hit) && activates(hit)) return presses;
    return takes(el, hit) ? null : `${lineage(el).includes(hit) ? 'a click goes past it, to' : 'it is covered by'} <${hit.localName}>`;
  });
}

const OFF = ':is(button, input, select, textarea):disabled, [aria-disabled=true]';

export const isOff = (target: Locator): Promise<boolean> => target.evaluateAll(([el], off) => !!el?.closest(off), OFF);

export async function clickGoesThrough(target: Locator): Promise<boolean> {
  const [direct = null] = await target.evaluateAll(whyNotClickable, { ...CLICK_RULES, direct: true });
  const [any = null] = await target.evaluateAll(whyNotClickable, CLICK_RULES);
  return direct !== null && any === null;
}

export async function pressesButton(target: Locator): Promise<boolean> {
  const [found] = await target.evaluateAll(whyNotClickable, { ...CLICK_RULES, avoid: BUTTONS_AND_LINKS, presses: PRESSES });
  return found === PRESSES;
}
