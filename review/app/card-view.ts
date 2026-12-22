import { shortName, type FeedCard } from './cards.ts';
import { button, el, find, icon, type IconName } from './dom.ts';
import { factsNode } from './facts.ts';
import { proofNode } from './proof.ts';
import { swipeable } from './swipe.ts';

const WORD: Record<FeedCard['state'], string> = { ready: 'Ready', waiting: 'Waiting', blocked: 'Blocked' };
const WHY_ICON: Record<FeedCard['state'], IconName> = { ready: 'pass', waiting: 'waiting', blocked: 'fail' };

export interface CardActions {
  merge: (node: HTMLElement, card: FeedCard) => void;
  sendBack: (node: HTMLElement, card: FeedCard, about: string | null) => void;
}

export const verbOf = ({ onto }: FeedCard): string => (onto ? 'Approve' : 'Merge');

function link(href: string, className: string, children: (Node | string)[]): HTMLAnchorElement {
  return el('a', { href, className, target: '_blank', rel: 'noopener noreferrer' }, children);
}

function summaryNode(text: string): HTMLElement | null {
  if (!text) return null;
  const node = button('summary', [el('span', { textContent: text })], () => { node.ariaExpanded = String(node.ariaExpanded !== 'true'); });
  node.ariaExpanded = 'false';
  return node;
}

function sizeNode({ url, size }: FeedCard): HTMLElement {
  const node = link(`${url}/files`, 'size', [el('span', { className: 'added', textContent: `+${size.added}` }), el('span', { className: 'removed', textContent: `−${size.removed}` })]);
  node.ariaLabel = `${size.added} lines added and ${size.removed} removed in ${size.files} files. Open the code on GitHub.`;
  return node;
}

export function placeCard(node: HTMLElement, { stack }: FeedCard, position: string): void {
  const label = find(node, '.meta .label', HTMLElement);
  label.hidden = stack === null;
  label.replaceChildren(...(stack ? [icon('stack'), `${stack.at} of ${stack.of} in stack`] : []));
  find(node, '.position', HTMLElement).textContent = position;
}

function metaRow(card: FeedCard): HTMLElement {
  return el('div', { className: 'meta' }, [
    el('span', { className: `state ${card.state}` }, [icon('pull'), card.sentBack ? 'Sent back' : WORD[card.state]]),
    el('span', { className: 'branches' }, [el('code', { textContent: card.base }), icon('into'), el('code', { textContent: card.head })]),
    sizeNode(card),
    el('span', { className: 'label', hidden: true }),
    card.preview ? link(card.preview, 'preview', ['Preview', icon('open')]) : null,
    el('span', { className: 'position' }),
  ]);
}

function headingNode(card: FeedCard): HTMLElement {
  return el('header', { className: 'heading' }, [
    link(card.url, 'repo', [card.repo]),
    el('h1', {}, [card.title, ' ', el('span', { className: 'number', textContent: `#${card.number}` })]),
    metaRow(card),
    summaryNode(card.summary),
    card.notice ? el('p', { className: 'notice', textContent: card.notice }) : null,
  ]);
}

export function cardNode(card: FeedCard, actions: CardActions): HTMLElement {
  const ready = card.state === 'ready';
  const holding = ready && card.held ? 'waiting' : card.state;
  const verb = verbOf(card);
  const node = el('article', { className: 'card', ariaLabel: `${shortName(card)}: ${card.title}`, tabIndex: -1 });
  const merge = (): void => actions.merge(node, card);
  const sendBack = (about: string | null): void => actions.sendBack(node, card, about);
  const mergeButton = button('action primary', [icon('merge'), verb], merge);
  mergeButton.disabled = !ready;
  node.append(
    el('div', { className: 'stamp', ariaHidden: 'true' }),
    el('div', { className: 'sheet' }, [headingNode(card), factsNode(card), proofNode(card, sendBack)]),
    el('footer', { className: 'merge-box' }, [
      el('p', { className: `why ${holding}` }, [icon(WHY_ICON[holding]), el('span', { textContent: card.held ?? card.why })]),
      button('action', [icon('back'), 'Send back'], () => sendBack(null)),
      mergeButton,
    ]),
  );
  swipeable(node, { right: { label: ready ? verb : `Can't ${verb.toLowerCase()} yet`, run: ready ? merge : null }, left: { label: 'Send back', run: () => sendBack(null) } });
  return node;
}
