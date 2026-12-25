import type { Card, PageCard } from '../shared/card.ts';
import { button, el, switcher } from './dom.ts';
import { loadNow } from './preload.ts';
import { enlarge, picturesNode } from './takes.ts';
import { linesNode } from './text.ts';

const FIRST_SPOTS = 3;
const FIRST_LINES = 12;
const narrow = matchMedia('(max-width: 759px)');

const nameOf = ({ options }: PageCard): string => options.join(', ') || 'desktop';
const pictureOf = ({ before, after }: PageCard): string => `${before} ${after}`;
const places = (count: number): string => (count === 1 ? '1 place' : `${count} places`);

function changesNode(page: PageCard, card: Card): HTMLElement {
  const { spots, moreSpots } = page;
  const words = spots.length > 0 && moreSpots === 0 ? [] : page.words;
  const pairs = spots.length > 0 ? spots : [page];
  const spotNodes = pairs.map((pair) => picturesNode({ title: page.path, ...pair, close: spots.length > 0, phone: page.phone }, card));
  const [lines, hidden] = [words.slice(0, FIRST_LINES), spotNodes.slice(FIRST_SPOTS)];
  const text = el('div', {}, lines.length > 0 ? [el('h4', { textContent: 'Text that changed' }), linesNode(lines)] : []);
  const rest = el('div', {});
  const more = button('more', [spots.length > 0 ? `Show all ${places(spots.length)} that changed` : 'Show all the text that changed'], () => {
    if (words.length > lines.length) text.lastElementChild?.replaceWith(linesNode(words));
    rest.replaceChildren(...hidden);
    more.remove();
  });
  const whole = button('more', [moreSpots > 0 ? `See the whole page, with ${places(moreSpots)} more` : 'See the whole page'], () => enlarge(page.path, page));
  const all = hidden.length > 0 || words.length > lines.length;
  return el('div', { className: 'changes' }, [text, ...spotNodes.slice(0, FIRST_SPOTS), rest, el('footer', { className: 'page-actions' }, [all ? more : null, whole])]);
}

function pageNode(pages: PageCard[], card: Card): HTMLElement {
  const distinct = [...Map.groupBy(pages, pictureOf).values()];
  const inOrder = distinct.toSorted(([a], [b]) => (Number(b?.phone) - Number(a?.phone)) * (narrow.matches ? 1 : -1));
  const body = el('div', {});
  const names = inOrder.map((alike) => alike.map(nameOf).join(' + '));
  const built = new Map<number, HTMLElement>();
  const views = switcher('Seen on', names.map((name) => name.replace(/^./, (first) => first.toUpperCase())), (at) => {
    const page = inOrder[at]?.[0];
    if (!page) return;
    const changes = built.get(at) ?? changesNode(page, card);
    built.set(at, changes);
    body.replaceChildren(changes);
    if (at > 0) loadNow(changes);
  });
  views.pick(0);
  return el('article', { className: 'criterion page' }, [
    el('header', {}, [el('h3', { textContent: `Page ${pages[0]?.path ?? ''}` }), names.length > 1 ? views.node : el('span', { className: 'label', textContent: names[0] ?? '' })]),
    body,
  ]);
}

export function pagesNode(card: Card): HTMLElement[] {
  const different = Map.groupBy(card.proof.pages.filter(({ look }) => look === 'different'), ({ path }) => path);
  return [...different.values()].map((views) => pageNode(views, card));
}
