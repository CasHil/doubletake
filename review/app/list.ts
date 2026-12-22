import { countsOf, shortName, type FeedCard } from './cards.ts';
import { button, calm, el, find, icon } from './dom.ts';

interface Entry {
  card: FeedCard;
  node: HTMLElement;
}

const list = find(document, '#list', HTMLElement);
const count = find(document, '#count', HTMLElement);
let rows = new Map<Element, HTMLElement>();

const goTo = (node: Element): void => node.scrollIntoView({ block: 'start', behavior: calm() ? 'instant' : 'smooth' });

function rowFor({ card, node }: Entry): HTMLElement {
  const detail = [shortName(card), countsOf(card)].filter(Boolean).join(' · ');
  const row = button(`row ${card.state}`, [
    icon(card.state === 'ready' ? 'pull' : 'waiting'),
    el('span', { className: 'name', textContent: card.title }),
    el('span', { className: 'detail', textContent: detail }),
  ], () => goTo(node));
  row.classList.toggle('stacked', (card.stack?.at ?? 1) > 1);
  row.title = card.why;
  return row;
}

function mark(current: Element): void {
  for (const [node, row] of rows) row.ariaCurrent = node === current ? 'true' : null;
  rows.get(current)?.scrollIntoView({ block: 'nearest' });
}

function refresh(): void {
  const open = [...rows].filter(([node]) => node.isConnected);
  for (const [node, row] of rows) row.hidden = !node.isConnected;
  count.textContent = String(open.length);
  count.hidden = false;
}

const seen = new IntersectionObserver((entries) => {
  const current = entries.find(({ isIntersecting }) => isIntersecting);
  if (current) mark(current.target);
}, { root: find(document, '#feed', HTMLElement), threshold: 0.6 });

export function showList(feed: HTMLElement, entries: Entry[]): void {
  seen.disconnect();
  rows = new Map(entries.map((entry) => [entry.node, rowFor(entry)]));
  list.replaceChildren(...rows.values());
  refresh();
  for (const { node } of entries) seen.observe(node);
  new MutationObserver(refresh).observe(feed, { childList: true });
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
