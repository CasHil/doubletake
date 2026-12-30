import type { Page } from 'playwright';
import { ringAround } from '../film/overlay.ts';
import type { Spot } from '../film/close-up.ts';
import type { Area } from './area.ts';
import { nameForms } from './name-forms.ts';
import { inAnySpelling } from './spellings.ts';

const MARK = 'data-doubletake-row';
const RULES = {
  mark: MARK,
  item: 'tr, [role=row], li, [role=listitem], article, [role=article], [role=option], [role=treeitem]',
  cell: 'td, th, [role=cell], [role=gridcell], [role=rowheader]',
  box: 'div, section, a, button, label, fieldset, details',
  line: 'p',
  terms: 'dl:has(> dt ~ dt)',
  menu: 'nav, [role=navigation]',
  control: 'button, input, select, textarea, img',
  alike: 0.5,
  title: 'h1, h2, h3, h4, h5, h6, [role=heading]',
  first: '*',
} as const;
const SAYS_AT_MOST = 60;

function markRows(names: Element[], { mark, item, cell, box, line, terms, menu, control, alike, title, first, forms }: Omit<typeof RULES, 'first'> & { first: string; forms: RegExp[] }): number {
  const formOf = (name: Element): number => {
    const own = [...name.childNodes].flatMap((node) => (node instanceof Text ? [node.data] : []));
    const texts = [name.textContent, ...own, name instanceof HTMLInputElement ? name.value : ''].map((text) => text.replace(/\s+/g, ' ').trim());
    const at = forms.findIndex((form) => texts.some((text) => form.test(text)));
    return at === -1 ? forms.length : at;
  };
  const partsOf = (el: Element): number => {
    const own = [...el.childNodes].filter((node) => node instanceof Text && node.data.trim() !== '').length;
    const inside = [...el.children].filter((child) => child.checkVisibility()).reduce((sum, child) => sum + partsOf(child), own);
    return inside === 0 && el.matches(control) ? 1 : inside;
  };
  const isAlike = (one: Element, other: Element, both = false): boolean => {
    if (one.localName !== other.localName || !other.checkVisibility()) return false;
    const all = new Set([...one.classList, ...other.classList]);
    const shared = [...one.classList].filter((name) => other.classList.contains(name)).length;
    const [shape, otherShape] = [one, other].map(({ children }) => [...children].map(({ localName }) => localName).join(' '));
    const [sameLook, sameShape] = [shared >= all.size * alike, shape !== '' && shape === otherShape];
    return both ? sameLook && sameShape : sameLook || sameShape;
  };
  const isOneOfMany = (el: Element): boolean => {
    const { top, bottom, height } = el.getBoundingClientRect();
    const others = [...(el.parentElement?.children ?? [])].filter((other) => other !== el && isAlike(el, other));
    return others.some((other) => {
      const its = other.getBoundingClientRect();
      const isBeside = Math.min(bottom, its.bottom) - Math.max(top, its.top) > Math.min(height, its.height) / 2;
      return !isBeside || partsOf(other) > 1 || el.querySelector(title) !== null;
    });
  };
  const isCardInTable = (el: Element): boolean =>
    partsOf(el) > 1 && [...(el.closest(item)?.querySelectorAll(el.localName) ?? [])].some((other) => !other.contains(el) && !el.contains(other) && isAlike(el, other, true) && partsOf(other) > 1);
  const isRow = (el: Element, name: Element): boolean => {
    if (el.matches(item)) return true;
    const mayBe = el.matches(box) || el.localName.includes('-') || (el.matches(line) && (formOf(name) > 0 || partsOf(el) > 1));
    return mayBe && (el.closest(cell) ? isCardInTable(el) : isOneOfMany(el));
  };
  const rowOf = (name: Element): Element | null => {
    for (let at: Element | null = name; at && at !== document.body;) {
      if (isRow(at, name)) return at;
      if (at.matches(terms)) return null;
      const root = at.getRootNode();
      at = at.assignedSlot ?? at.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
    }
    return null;
  };
  for (const old of document.querySelectorAll(`[${mark}]`)) old.removeAttribute(mark);
  const all = names.flatMap((name) => {
    const row = rowOf(name);
    return row ? [{ row, form: formOf(name) + (name.closest(first) ? 0 : 0.5) + (row.closest(menu) ? forms.length + 1 : 0) }] : [];
  });
  const best = Math.min(...all.map(({ form }) => form));
  const rows = [...new Set(all.filter(({ form }) => form === best).map(({ row }) => row))];
  if (rows.length === 1) rows[0]?.setAttribute(mark, '');
  return rows.length;
}

export function countRows(page: Page, name: string, first: string = RULES.first): Promise<number> {
  const forms = nameForms(name).flatMap(({ name: form }) => (form instanceof RegExp ? [form] : [])).slice(0, 2);
  return page.getByText(inAnySpelling(name)).filter({ visible: true }).evaluateAll(markRows, { ...RULES, first, forms });
}

export function onlyInRow(page: Page): Area {
  const inside = page.locator(`[${MARK}], [${MARK}] *`);
  return {
    getByLabel: (...args) => page.getByLabel(...args).and(inside),
    getByPlaceholder: (...args) => page.getByPlaceholder(...args).and(inside),
    getByRole: (...args) => page.getByRole(...args).and(inside),
    getByText: (...args) => page.getByText(...args).and(inside),
    getByTitle: (...args) => page.getByTitle(...args).and(inside),
    locator: (...args) => page.locator(...args).and(inside),
  };
}

export async function areaOf(page: Page, row: string | undefined): Promise<Area | null> {
  if (row === undefined) return page;
  return (await countRows(page, row)) === 1 ? onlyInRow(page) : null;
}

export const markedRow = (page: Page): ReturnType<Page['locator']> => page.locator(`[${MARK}]`);

export async function whyNoRow(page: Page, row: string): Promise<string | null> {
  const rows = await countRows(page, row);
  if (rows === 1) return null;
  if (rows > 1) return `${rows} rows or cards say "${row}", so it isn't clear which one is meant. Use a text that only one of them has.`;
  const isThere = (await page.getByText(row).filter({ visible: true }).count()) > 0;
  return isThere ? `"${row}" is on the page, but not in something that Doubletake sees as a row or card.` : `No row or card says "${row}".`;
}

export async function rowSays(page: Page, timeout: number): Promise<string> {
  const words = (await markedRow(page).innerText({ timeout })).replace(/\s+/g, ' ').trim();
  return words.length > SAYS_AT_MOST ? `${words.slice(0, SAYS_AT_MOST)}…` : words;
}

export const ringRow = (page: Page, timeout: number): Promise<Spot> => markedRow(page).evaluate(ringAround, 'row' as const, { timeout });
