import type { Locator, Page } from 'playwright';

const scrollsLess = new WeakSet<Page>();
const EDGE = 24;

export const scrollLess = (page: Page): void => void scrollsLess.add(page);

export async function staysWhereItIs(locator: Locator, timeout: number): Promise<boolean> {
  if (!scrollsLess.has(locator.page())) return false;
  return locator.evaluate((el, edge) => {
    const { top, bottom, left, width, height } = el.getBoundingClientRect();
    if (height === 0 || top < edge || bottom > innerHeight - edge) return false;
    return [top + 1, top + height / 2, bottom - 1].every((y) => {
      const hit = document.elementFromPoint(left + width / 2, y);
      return hit !== null && (el.contains(hit) || hit.contains(el));
    });
  }, EDGE, { timeout });
}
