import { countsOf, shortName, type FeedCard } from './cards.ts';
import { button, calm, el, find, icon } from './dom.ts';

interface Entry {
  card: FeedCard;
  node: HTMLElement;
}

const list = find(document, '#list', HTMLElement);
let rows = new Map<Element, HTMLElement>();
let onChange: (open: number) => void = () => {};

const goTo = (node: Element): void => node.scrollIntoView({ block: 'start', behavior: calm() ? 'instant' : 'smooth' });

function rowFor({ card, node }: Entry): HTMLElement {
  const detail = [shortName(card), card.held ?? countsOf(card)].filter(Boolean).join(' · ');
  const row = button(`row ${card.state}`, [
    icon(card.held ? 'waiting' : 'pull'),
    el('span', { className: 'name', textContent: card.title }),
    el('span', { className: 'detail', textContent: detail }),
  ], () => goTo(node));
  row.classList.toggle('stacked', (card.stack?.at ?? 1) > 1);
  row.title = card.held ?? card.why;
  return row;
}

function mark(current: Element): void {
  for (const [node, row] of rows) row.ariaCurrent = node === current ? 'true' : null;
  rows.get(current)?.scrollIntoView({ block: 'nearest' });
}

function refresh(): void {
  for (const [node, row] of rows) row.hidden = !node.isConnected;
  onChange([...rows.keys()].filter((node) => node.isConnected).length);
}

const seen = new IntersectionObserver((entries) => {
  const current = entries.find(({ isIntersecting }) => isIntersecting);
  if (current) mark(current.target);
}, { root: find(document, '#feed', HTMLElement), threshold: 0.6 });

const removed = new MutationObserver(refresh);

export function showList(feed: HTMLElement, entries: Entry[], changed: (open: number) => void): void {
  seen.disconnect();
  onChange = changed;
  rows = new Map(entries.map((entry) => [entry.node, rowFor(entry)]));
  list.replaceChildren(...rows.values());
  refresh();
  for (const { node } of entries) seen.observe(node);
  removed.observe(feed, { childList: true });
}

function move(by: number): void {
  const open = [...rows].filter(([node]) => node.isConnected);
  const at = open.findIndex(([, row]) => row.ariaCurrent === 'true');
  const next = open[Math.min(open.length - 1, Math.max(0, at + by))];
  if (next) goTo(next[0]);
}

document.addEventListener('keydown', ({ key, metaKey, ctrlKey, altKey }) => {
  if (metaKey || ctrlKey || altKey || document.querySelector('dialog[open]')) return;
  if (key === 'j') move(1);
  if (key === 'k') move(-1);
});
