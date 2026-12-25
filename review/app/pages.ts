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

const textNodes = (lines: PageCard['words']): HTMLElement[] => (lines.length > 0 ? [el('h4', { textContent: 'Text that changed' }), linesNode(lines)] : []);

function changesNode(page: PageCard, card: Card): HTMLElement {
  const { spots, moreSpots, words } = page;
  const pairs = spots.length > 0 ? spots : [page];
  const spotNodes = pairs.map((pair) => picturesNode({ title: page.path, ...pair, close: spots.length > 0, phone: page.phone }, card));
  const [lines, hidden] = [spots.length > 0 && moreSpots === 0 ? [] : words.slice(0, FIRST_LINES), spotNodes.slice(FIRST_SPOTS)];
  const text = el('div', {}, textNodes(lines));
  const [rest, below] = [el('div', {}), el('div', { className: 'wording' })];
  const more = button('more', [`Show all ${places(spots.length)} that changed`], () => {
    rest.replaceChildren(...hidden);
    more.remove();
  });
  const wording = button('more', [lines.length > 0 ? 'Show all the text that changed' : 'Show the text that changed'], () => {
    (lines.length > 0 ? text : below).replaceChildren(...textNodes(words));
    wording.remove();
  });
  const whole = button('more', [moreSpots > 0 ? `See the whole page, with ${places(moreSpots)} more` : 'See the whole page'], () => enlarge(page.path, page));
  const actions = [hidden.length > 0 ? more : null, words.length > lines.length ? wording : null, whole];
  return el('div', { className: 'changes' }, [text, ...spotNodes.slice(0, FIRST_SPOTS), rest, below, el('footer', { className: 'page-actions' }, actions)]);
}

function viewsNode(pages: PageCard[], card: Card): { views: HTMLElement; body: HTMLElement } {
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
  return { views: names.length > 1 ? views.node : el('span', { className: 'label', textContent: names[0] ?? '' }), body };
}

function alikeNode(paths: string[], pick: (path: string) => void): HTMLElement {
  const buttons = paths.map((path) => button('path', [path], () => pick(path)));
  return el('p', { className: 'alike' }, ['The same text changed on ', ...buttons]);
}

function pageNode(alike: Map<string, PageCard[]>, card: Card): HTMLElement {
  const node = el('article', { className: 'criterion page' });
  const title = el('span', {});
  const heading = el('h3', {}, [title]);
  const show = (path: string): void => {
    const { views, body } = viewsNode(alike.get(path) ?? [], card);
    const others = [...alike.keys()].filter((other) => other !== path);
    title.textContent = `Page ${path}`;
    node.replaceChildren(el('header', {}, [heading, views]), body, ...(others.length > 0 ? [alikeNode(others, (other) => { show(other); loadNow(node); })] : []));
  };
  show([...alike.keys()][0] ?? '');
  return node;
}

const changeOf = ({ words, spots, moreSpots }: PageCard): string => JSON.stringify([words, spots.length + moreSpots]);

function whatChanged(pages: PageCard[]): string {
  if (pages.some(({ words }) => words.length === 0)) return pages[0]?.path ?? '';
  return [...new Set(pages.map(changeOf))].toSorted().join('\n');
}

export function pagesNode(card: Card): HTMLElement[] {
  const different = Map.groupBy(card.proof.pages.filter(({ look }) => look === 'different'), ({ path }) => path);
  return [...Map.groupBy(different, ([, pages]) => whatChanged(pages)).values()].map((alike) => pageNode(new Map(alike), card));
}
