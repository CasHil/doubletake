import { shortName, type FeedCard } from './cards.ts';
import { button, el, icon, type IconName } from './dom.ts';
import { proofView } from './proof.ts';
import { swipeable } from './swipe.ts';

const STATE_ICON: Record<FeedCard['state'], IconName> = { ready: 'pass', waiting: 'waiting', blocked: 'fail' };

export interface CardActions {
  merge: (node: HTMLElement, card: FeedCard) => void;
  sendBack: (node: HTMLElement, card: FeedCard, about: string) => void;
}

export const verbOf = ({ onto }: FeedCard): string => (onto ? 'Approve' : 'Merge');

function placeOf({ stack, onto, into }: FeedCard): string | null {
  if (stack) return `${stack.at} of ${stack.of} in a stack${onto ? `, on ${onto}` : ''}`;
  if (onto) return `Stacked on ${onto}`;
  return into ? `Merges into ${into}` : null;
}

function link(href: string, className: string, children: (Node | string)[]): HTMLAnchorElement {
  return el('a', { href, className, target: '_blank', rel: 'noopener noreferrer' }, children);
}

function summaryNode(text: string): HTMLElement | null {
  if (!text) return null;
  const node = button('summary', [el('span', { textContent: text })], () => { node.ariaExpanded = String(node.ariaExpanded !== 'true'); });
  node.ariaExpanded = 'false';
  return node;
}

function topRow(card: FeedCard, position: string): HTMLElement {
  const preview = card.preview ? link(card.preview, 'preview', ['Preview', icon('open')]) : null;
  return el('header', { className: 'top' }, [link(card.url, 'repo', [shortName(card)]), el('span', { className: 'position', textContent: position }), preview]);
}

function headingNode(card: FeedCard): HTMLElement {
  const place = placeOf(card);
  return el('div', { className: 'heading' }, [
    el('p', { className: `standing ${card.state}` }, [icon(STATE_ICON[card.state]), card.sentBack ? `Sent back. ${card.why}` : card.why]),
    el('h1', { textContent: card.title }),
    place ? el('p', { className: 'place', textContent: place }) : null,
    summaryNode(card.summary),
    card.notice ? el('p', { className: 'notice', textContent: card.notice }) : null,
  ]);
}

export function cardNode(card: FeedCard, position: string, actions: CardActions): HTMLElement {
  const proof = proofView(card);
  const ready = card.state === 'ready';
  const label = ready ? verbOf(card) : `Can't ${verbOf(card).toLowerCase()}${card.state === 'waiting' ? ' yet' : ''}`;
  const node = el('article', { className: 'card', ariaLabel: `${shortName(card)}: ${card.title}`, tabIndex: -1 });
  const merge = (): void => actions.merge(node, card);
  const sendBack = (): void => actions.sendBack(node, card, proof.current());
  const mergeButton = button('action primary', [ready ? icon('pass') : null, label], merge);
  mergeButton.disabled = !ready;
  node.append(
    el('div', { className: 'stamp', ariaHidden: 'true' }),
    el('div', { className: 'sheet' }, [topRow(card, position), headingNode(card), proof.node]),
    el('div', { className: 'actions' }, [button('action', [icon('back'), 'Send back'], sendBack), mergeButton]),
  );
  swipeable(node, { right: { label, run: ready ? merge : null }, left: { label: 'Send back', run: sendBack } });
  return node;
}
