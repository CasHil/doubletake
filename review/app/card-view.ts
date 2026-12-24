import type { Card } from '../shared/card.ts';
import { shortName } from './cards.ts';
import { button, el, icon } from './dom.ts';
import { careNode, factsNode } from './facts.ts';
import { proofNode } from './proof.ts';
import { swipeable } from './swipe.ts';

export interface CardActions {
  merge: (node: HTMLElement, card: Card) => void;
  sendBack: (node: HTMLElement, card: Card, about: string | null) => void;
}

function link(href: string, className: string, children: (Node | string)[]): HTMLAnchorElement {
  return el('a', { href, className, target: '_blank', rel: 'noopener noreferrer' }, children);
}

function sizeNode({ url, size }: Card): HTMLElement {
  const node = link(`${url}/files`, 'size', [el('span', { className: 'added', textContent: `+${size.added}` }), el('span', { className: 'removed', textContent: `−${size.removed}` })]);
  node.ariaLabel = `${size.added} lines added and ${size.removed} removed in ${size.files} files. Open the code on GitHub.`;
  return node;
}

function metaRow(card: Card): HTMLElement {
  return el('div', { className: 'meta' }, [
    link(card.url, 'repo', [shortName(card)]),
    card.into ? el('span', { className: 'label', textContent: `Into ${card.into}` }) : null,
    card.preview ? link(card.preview, 'preview', ['Preview', icon('open')]) : null,
    sizeNode(card),
  ]);
}

function headingNode(card: Card): HTMLElement {
  return el('header', { className: 'heading' }, [
    metaRow(card),
    el('h1', { textContent: card.title }),
    card.summary ? el('p', { className: 'summary', textContent: card.summary }) : null,
    card.notice ? el('p', { className: 'notice', textContent: card.notice }) : null,
  ]);
}

export function cardNode(card: Card, actions: CardActions): HTMLElement {
  const node = el('article', { className: 'card', ariaLabel: `${shortName(card)}: ${card.title}`, tabIndex: -1 });
  const merge = (): void => actions.merge(node, card);
  const sendBack = (about: string | null): void => actions.sendBack(node, card, about);
  node.append(
    el('div', { className: 'stamp', ariaHidden: 'true' }),
    el('div', { className: 'sheet' }, [headingNode(card), careNode(card), proofNode(card, sendBack), factsNode(card)]),
    el('footer', { className: 'merge-box' }, [
      button('action', [icon('back'), 'Send back'], () => sendBack(null)),
      button('action primary', [icon('merge'), 'Merge'], merge),
    ]),
  );
  swipeable(node, { right: { label: 'Merge', run: merge }, left: { label: 'Send back', run: () => sendBack(null) } });
  return node;
}
