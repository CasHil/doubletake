import type { Card, PageCard } from '../shared/card.ts';
import { button, el, icon } from './dom.ts';
import { enlarge, picturesNode } from './takes.ts';
import { linesNode } from './text.ts';

const FIRST_SPOTS = 3;
const FIRST_LINES = 12;
const narrow = matchMedia('(max-width: 759px)');

const nameOf = ({ options }: PageCard): string => options.join(', ') || 'desktop';
const pictureOf = ({ before, after }: PageCard): string => `${before} ${after}`;
const places = (count: number): string => (count === 1 ? '1 place' : `${count} places`);

function changesNode(page: PageCard, card: Card): HTMLElement {
  const { spots, moreSpots, words } = page;
  const pairs = spots.length > 0 ? spots : [page];
  const spotNodes = pairs.map((pair) => picturesNode({ title: page.path, ...pair, close: spots.length > 0, phone: page.phone }, card));
  const [lines, hidden] = [words.slice(0, FIRST_LINES), spotNodes.slice(FIRST_SPOTS)];
  const text = el('div', {}, lines.length > 0 ? [linesNode(lines)] : []);
  const rest = el('div', {});
  const more = button('more', [`Show all ${places(spots.length)} that changed`], () => {
    text.replaceChildren(linesNode(words));
    rest.replaceChildren(...hidden);
    more.remove();
  });
  const whole = button('more', [moreSpots > 0 ? `See the whole page, with ${places(moreSpots)} more` : 'See the whole page'], () => enlarge(page.path, page));
  const all = hidden.length > 0 || words.length > lines.length;
  return el('div', {}, [text, ...spotNodes.slice(0, FIRST_SPOTS), rest, el('footer', { className: 'page-actions' }, [all ? more : null, whole])]);
}

function pageNode(views: PageCard[], card: Card): HTMLElement {
  const distinct = [...Map.groupBy(views, pictureOf).values()];
  const inOrder = distinct.toSorted(([a], [b]) => (Number(b?.phone) - Number(a?.phone)) * (narrow.matches ? 1 : -1));
  const body = el('div', {});
  const tabs = inOrder.flatMap((alike) => {
    const [page] = alike;
    if (!page) return [];
    const tab = button('view', [alike.map(nameOf).join(' and ')], () => {
      for (const other of tabs) other.ariaPressed = String(other === tab);
      body.replaceChildren(changesNode(page, card));
    });
    return [tab];
  });
  tabs[0]?.click();
  return el('article', { className: 'criterion page' }, [
    el('header', {}, [
      el('span', { className: 'verdict unchecked', role: 'img', ariaLabel: 'Looks different', title: 'Looks different' }, [icon('alert')]),
      el('h3', {}, [el('code', { textContent: views[0]?.path ?? '' })]),
      el('div', { className: 'views', role: 'group', ariaLabel: 'Seen on' }, tabs),
    ]),
    body,
  ]);
}

export function pagesNode(card: Card): HTMLElement[] {
  const all = Map.groupBy(card.proof.pages, ({ path }) => path);
  const different = [...Map.groupBy(card.proof.pages.filter(({ look }) => look === 'different'), ({ path }) => path).values()];
  if (different.length === 0) return [];
  const count = el('span', { textContent: `${different.length} of ${all.size} look different` });
  return [el('header', { className: 'bar' }, [el('h2', { textContent: 'Pages' }), count]), ...different.map((views) => pageNode(views, card))];
}
