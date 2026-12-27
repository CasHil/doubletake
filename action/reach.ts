import type { Locator } from 'playwright';
import { EDITABLE } from './fields.ts';

export const REACH = { button: 'button, [role=button], a, [role=link]', control: 'button, a, input, select, textarea, summary, option, [role], [tabindex]', whole: 'summary, label', editable: EDITABLE, most: 20, direct: false };

export const CONTROLS = `button, a, input, summary, option, label, ${['button', 'link', 'tab', 'option', 'switch', 'checkbox', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'treeitem'].map((role) => `[role=${role}]`).join(', ')}`;

export function whatCovers(elements: Element[], { button, control, whole, editable, most, direct }: typeof REACH): (string | null)[] {
  const lineage = (el: Element | null): Element[] => {
    if (!el) return [];
    const root = el.getRootNode();
    return [el, ...lineage(el.assignedSlot ?? el.parentElement ?? (root instanceof ShadowRoot ? root.host : null))];
  };
  const deepest = (x: number, y: number, root: Document | ShadowRoot = document): Element | null => {
    const hit = root.elementFromPoint(x, y);
    return hit?.shadowRoot && hit.shadowRoot !== root ? deepest(x, y, hit.shadowRoot) ?? hit : hit;
  };
  const takes = (el: Element, hit: Element): boolean => {
    if (lineage(hit).includes(el.closest(button) ?? el)) return true;
    if (direct) return false;
    const part = el.closest(control);
    return getComputedStyle(el).pointerEvents === 'none' ? (!part || lineage(hit).includes(part)) && hit.closest(editable) !== null : el.closest(whole)?.contains(hit) === true;
  };
  return elements.slice(0, most).map((el) => {
    const before = lineage(el).map((box) => ({ box, left: box.scrollLeft, top: box.scrollTop }));
    el.scrollIntoView({ behavior: 'instant', block: 'center' });
    const box = [...el.getClientRects()].find(({ width, height }) => width > 0 && height > 0);
    const hit = box ? deepest(box.x + box.width / 2, box.y + box.height / 2) : null;
    for (const { box: scrolled, left, top } of before) scrolled.scrollTo({ left, top, behavior: 'instant' });
    if (!hit) return 'it is outside the screen';
    return takes(el, hit) ? null : `${lineage(el).includes(hit) ? 'a click goes past it, to' : 'it is covered by'} <${hit.localName}>`;
  });
}

export async function passesOn(target: Locator): Promise<boolean> {
  const [direct = null] = await target.evaluateAll(whatCovers, { ...REACH, direct: true });
  const [any = null] = await target.evaluateAll(whatCovers, REACH);
  return direct !== null && any === null;
}
