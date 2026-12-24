import type { Card } from '../shared/card.ts';
import { shortName } from './cards.ts';
import { button, el, find, icon } from './dom.ts';
import { factsNode } from './facts.ts';
import { proofNode } from './proof.ts';
import { swipeable } from './swipe.ts';

export interface CardActions {
  merge: (node: HTMLElement, card: Card) => void;
  sendBack: (node: HTMLElement, card: Card, about: string | null) => void;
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

function sizeNode({ url, size }: Card): HTMLElement {
  const node = link(`${url}/files`, 'size', [el('span', { className: 'added', textContent: `+${size.added}` }), el('span', { className: 'removed', textContent: `−${size.removed}` })]);
  node.ariaLabel = `${size.added} lines added and ${size.removed} removed in ${size.files} files. Open the code on GitHub.`;
  return node;
}

export function placeCard(node: HTMLElement, position: string): void {
  find(node, '.position', HTMLElement).textContent = position;
}

function metaRow(card: Card): HTMLElement {
  return el('div', { className: 'meta' }, [
    el('span', { className: 'state' }, [icon('pull'), 'Ready']),
    el('span', { className: 'branches' }, [el('code', { textContent: card.base }), icon('into'), el('code', { textContent: card.head })]),
    sizeNode(card),
    card.preview ? link(card.preview, 'preview', ['Preview', icon('open')]) : null,
    el('span', { className: 'position' }),
  ]);
}

function headingNode(card: Card): HTMLElement {
  return el('header', { className: 'heading' }, [
    link(card.url, 'repo', [card.repo]),
    el('h1', {}, [card.title, ' ', el('span', { className: 'number', textContent: `#${card.number}` })]),
    metaRow(card),
    summaryNode(card.summary),
    card.notice ? el('p', { className: 'notice', textContent: card.notice }) : null,
  ]);
}

export function cardNode(card: Card, actions: CardActions): HTMLElement {
  const node = el('article', { className: 'card', ariaLabel: `${shortName(card)}: ${card.title}`, tabIndex: -1 });
  const merge = (): void => actions.merge(node, card);
  const sendBack = (about: string | null): void => actions.sendBack(node, card, about);
  node.append(
    el('div', { className: 'stamp', ariaHidden: 'true' }),
    el('div', { className: 'sheet' }, [headingNode(card), factsNode(card), proofNode(card, sendBack)]),
    el('footer', { className: 'merge-box' }, [
      el('p', { className: 'why' }, [icon('pass'), el('span', { textContent: card.why })]),
      button('action', [icon('back'), 'Send back'], () => sendBack(null)),
      button('action primary', [icon('merge'), 'Merge'], merge),
    ]),
  );
  swipeable(node, { right: { label: 'Merge', run: merge }, left: { label: 'Send back', run: () => sendBack(null) } });
  return node;
}
