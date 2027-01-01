import type { Card, CriterionCard, PageCard } from '../shared/card.ts';
import { button, calm, el, switcher } from './dom.ts';
import { loadNow } from './preload.ts';
import { enlarge, picturesNode, takesNode } from './takes.ts';
import { linesNode } from './text.ts';

const FIRST_SPOTS = 3;
const FIRST_LINES = 12;
const narrow = matchMedia('(max-width: 759px)');

const nameOf = ({ options }: PageCard): string => options.join(', ') || 'desktop';
const pictureOf = ({ before, after }: PageCard): string => `${before} ${after}`;
const places = (count: number): string => (count === 1 ? '1 place' : `${count} places`);

const textNodes = (lines: PageCard['words']): HTMLElement[] => (lines.length > 0 ? [el('h4', { textContent: 'Text that changed' }), linesNode(lines)] : []);

interface Changed extends Pick<PageCard, 'before' | 'after' | 'spots' | 'moreSpots' | 'words' | 'phone'> {
  title: string;
  whole: 'page' | 'picture';
}

function placeNode(title: string, { before, after, clip }: PageCard['spots'][number], card: Card): HTMLElement {
  if (clip === null || calm()) return picturesNode({ title, before, after, close: true, phone: false }, card);
  return takesNode({ title, options: [], phone: false, both: clip, before: { clip: before }, after: { clip: after } }, card);
}

function changesNode(changed: Changed, card: Card): HTMLElement {
  const { title, spots, moreSpots, words } = changed;
  const spotNodes = spots.length > 0 ? spots.map((spot) => placeNode(title, spot, card)) : [picturesNode({ ...changed, close: false }, card)];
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
  const whole = button('more', [moreSpots > 0 ? `See the whole ${changed.whole}, with ${places(moreSpots)} more` : `See the whole ${changed.whole}`], () => enlarge(title, changed));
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
    const changes = built.get(at) ?? changesNode({ ...page, title: page.path, whole: 'page' }, card);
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

export function endNode({ title, phone, end }: CriterionCard, card: Card): HTMLElement | null {
  if (end?.look !== 'different') return null;
  return el('article', { className: 'criterion page' }, [
    el('header', {}, [el('h3', { textContent: `Also different: ${title}` })]),
    el('p', { className: 'alike', textContent: 'It holds before and after, but it ends with a different picture.' }),
    changesNode({ ...end, title, phone, words: [], whole: 'picture' }, card),
  ]);
}

const changeOf = ({ words, spots, moreSpots }: PageCard): string => JSON.stringify([words, spots.length + moreSpots]);

function whatChanged(pages: PageCard[]): string {
  if (pages.some(({ words }) => words.length === 0)) return pages[0]?.path ?? '';
  return [...new Set(pages.map(changeOf))].toSorted().join('\n');
}

const byPath = (pages: PageCard[]): Map<string, PageCard[]> => Map.groupBy(pages, ({ path }) => path);

export function pagesNode(card: Card): HTMLElement[] {
  const different = byPath(card.proof.pages.filter(({ look, watchedIn }) => look === 'different' && watchedIn === null));
  return [...Map.groupBy(different, ([, pages]) => whatChanged(pages)).values()].map((alike) => pageNode(new Map(alike), card));
}

export function withPages(clip: HTMLElement, { n }: CriterionCard, card: Card): HTMLElement[] {
  const alike = byPath(card.proof.pages.filter(({ watchedIn }) => watchedIn === n));
  if (alike.size === 0) return [clip];
  const name = alike.size === 1 ? 'See the whole page' : `Same change on ${alike.size} pages`;
  let pages: HTMLElement | null = null;
  const flip = button('more', [name], () => {
    const showsClip = clip.isConnected;
    pages ??= pageNode(alike, card);
    (showsClip ? clip : pages).replaceWith(showsClip ? pages : clip);
    flip.textContent = showsClip ? 'Back to the clip' : name;
    if (showsClip) loadNow(pages);
  });
  return [clip, el('footer', { className: 'page-actions' }, [flip])];
}
