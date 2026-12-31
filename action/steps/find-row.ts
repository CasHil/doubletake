import type { JSHandle, Page } from 'playwright';
import { nameForms } from './name-forms.ts';
import { inAnySpelling } from './spellings.ts';

const MARK = 'data-doubletake-row';
const RULES = {
  item: 'tr, [role=row], li, [role=listitem], article, [role=article], [role=option], [role=treeitem]',
  cell: 'td, th, [role=cell], [role=gridcell], [role=rowheader]',
  box: 'div, section, a, button, label, fieldset, details',
  line: 'p',
  terms: 'dl:has(> dt ~ dt)',
  menu: 'nav, [role=navigation]',
  control: 'button, input, select, textarea, img',
  title: 'h1, h2, h3, h4, h5, h6, [role=heading]',
  plain: 'div, span',
  opening: 'slot',
  half: 0.5,
} as const;

type Rules = typeof RULES;
type Row = { row: Element; isClear: boolean } | null;

interface Shapes {
  partsOf: (el: Element) => number;
  compare: (one: Element, other: Element) => { look: boolean; shape: boolean };
  peersOf: (el: Element) => Element[];
  peersBeside: (el: Element) => Element[];
}

interface Rows {
  rowOf: (name: Element, isOnlyName: boolean) => Row;
}

function readShapes({ control, half }: Rules): Shapes {
  const partsOf = (el: Element): number => {
    const own = [...el.childNodes].filter((node) => node instanceof Text && node.data.trim() !== '').length;
    const inside = [...el.children].filter((child) => child.checkVisibility()).reduce((sum, child) => sum + partsOf(child), own);
    return inside === 0 && el.matches(control) ? 1 : inside;
  };
  const compare = (one: Element, other: Element): { look: boolean; shape: boolean } => {
    const all = new Set([...one.classList, ...other.classList]);
    const shared = [...one.classList].filter((name) => other.classList.contains(name)).length;
    const [shape, otherShape] = [one, other].map(({ children }) => [...children].map(({ localName }) => localName).join(' '));
    return { look: shared >= all.size * half, shape: shape !== '' && shape === otherShape };
  };
  const peersOf = (el: Element): Element[] =>
    [...(el.parentNode?.children ?? [])].filter((other) => other !== el && other.localName === el.localName && other.checkVisibility() && Object.values(compare(el, other)).includes(true));
  const peersBeside = (el: Element): Element[] => {
    const { top, bottom, height } = el.getBoundingClientRect();
    return peersOf(el).filter((other) => {
      const its = other.getBoundingClientRect();
      return Math.min(bottom, its.bottom) - Math.max(top, its.top) > Math.min(height, its.height) * half;
    });
  };
  return { partsOf, compare, peersOf, peersBeside };
}

function readRows({ partsOf, compare, peersOf, peersBeside }: Shapes, { item, cell, box, line, terms, title, plain, opening }: Rules): Rows {
  const isTitled = (el: Element): boolean => {
    const own = el.querySelector(title);
    return own !== null && peersOf(el).some((other) => other.querySelector(title)?.localName === own.localName);
  };
  const isOneOfMany = (el: Element): boolean =>
    peersOf(el).length > peersBeside(el).length || peersBeside(el).some((other) => partsOf(other) > 1 || isTitled(el));
  const isCardInTable = (el: Element): boolean =>
    partsOf(el) > 1 && [...(el.closest(item)?.querySelectorAll(el.localName) ?? [])].some((other) =>
      !other.contains(el) && !el.contains(other) && other.checkVisibility() && !Object.values(compare(el, other)).includes(false) && partsOf(other) > 1);
  const isRow = (el: Element, isOnlyName: boolean): boolean => {
    if (el.matches(item)) return true;
    const mayBe = el.matches(box) || el.localName.includes('-') || (el.matches(line) && (!isOnlyName || partsOf(el) > 1));
    return mayBe && (el.closest(cell) ? isCardInTable(el) : isOneOfMany(el));
  };
  const outOf = (el: Element): Element | null => {
    if (el.matches(terms)) return null;
    const root = el.getRootNode();
    return el.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
  };
  const rowFrom = (from: Element | null, isOnlyName: boolean): Element | null => {
    for (let at = from; at && at !== document.body; at = outOf(at)) if (isRow(at, isOnlyName)) return at;
    return null;
  };
  const hasSamePlace = (name: Element, inside: Element, other: Element): boolean => {
    const path: number[] = [];
    for (let at: Element | null = name; at && at !== inside; at = at.parentElement) path.unshift([...(at.parentElement?.children ?? [])].indexOf(at));
    const there = path.reduce<Element | undefined>((at, index) => at?.children[index], other);
    return there?.localName === name.localName && compare(name, there).look;
  };
  const isWhole = (row: Element, name: Element): boolean => {
    const saysMore = (other: Element): boolean => name !== row && (name.className !== '' || !name.matches(plain)) && hasSamePlace(name, row, other);
    return isTitled(row) || (partsOf(row) > 1 && peersOf(row).some((other) => compare(row, other).shape || saysMore(other)));
  };
  const isCellOf = (row: Element, around: Element, name: Element): boolean => {
    if (partsOf(row) > 1) return false;
    const others = peersOf(around);
    const alike = others.filter((other) => hasSamePlace(name, around, other));
    return peersBeside(row).length > 0 ? around.matches(item) || alike.length > 0 : around.matches(item) && alike.length === others.length;
  };
  const showsWhatIsOutside = (row: Element): boolean =>
    row.getRootNode() instanceof ShadowRoot && [...row.querySelectorAll<HTMLSlotElement>(opening)].some((slot) => slot.assignedNodes().some((node) => node instanceof Element || node.textContent?.trim() !== ''));
  const rowOf = (name: Element, isOnlyName: boolean): Row => {
    let row = rowFrom(name, isOnlyName);
    while (row && !row.matches(item) && !row.closest(cell) && !isWhole(row, name)) {
      const around = rowFrom(outOf(row), isOnlyName);
      if (!around || !isCellOf(row, around, name)) return { row, isClear: false };
      row = around;
    }
    return row && { row, isClear: !showsWhatIsOutside(row) };
  };
  return { rowOf };
}

function markRows(names: Element[], { rows: { rowOf }, mark, menu, first, forms }: { rows: Rows; mark: string; menu: string; first: string; forms: RegExp[] }): number {
  const formOf = (name: Element): number => {
    const own = [...name.childNodes].flatMap((node) => (node instanceof Text ? [node.data] : []));
    const texts = [name.textContent, ...own, name instanceof HTMLInputElement ? name.value : ''].map((text) => text.replace(/\s+/g, ' ').trim());
    const at = forms.findIndex((form) => texts.some((text) => form.test(text)));
    return at === -1 ? forms.length : at;
  };
  const all = names.flatMap((name) => {
    const found = rowOf(name, formOf(name) === 0);
    return found ? [{ ...found, form: formOf(name) + (name.closest(first) ? 0 : 0.5) + (found.row.closest(menu) ? forms.length + 1 : 0) }] : [];
  });
  const best = Math.min(...all.map(({ form }) => form));
  const likely = all.filter(({ form }) => form === best);
  const rows = new Set(likely.map(({ row }) => row));
  if (rows.size === 1 && !likely.every(({ isClear }) => isClear)) return -1;
  if (rows.size === 1) likely[0]?.row.setAttribute(mark, '');
  return rows.size;
}

export async function findRows(page: Page, name: string, first = '*'): Promise<number | 'unclear'> {
  const forms = nameForms(name).flatMap(({ name: form }) => (form instanceof RegExp ? [form] : [])).slice(0, 2);
  const shapes = await page.evaluateHandle(readShapes, RULES);
  const rows: JSHandle<Rows> = await shapes.evaluateHandle(readRows, RULES);
  await markedRow(page).evaluateAll((old, mark) => { for (const row of old) row.removeAttribute(mark); }, MARK);
  const count = await page.getByText(inAnySpelling(name)).filter({ visible: true }).evaluateAll(markRows, { rows, mark: MARK, menu: RULES.menu, first, forms });
  return count === -1 ? 'unclear' : count;
}

export const markedRow = (page: Page): ReturnType<Page['locator']> => page.locator(`[${MARK}]`);
