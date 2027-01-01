import type { Card } from '../shared/card.ts';
import { shortName } from './cards.ts';
import { button, el, find, icon } from './dom.ts';
import type { Refusal } from './decide.ts';
import { factsNode } from './facts.ts';
import { proofNode } from './proof.ts';
import { resultNode } from './result.ts';
import { markCurrent, tapThrough } from './story.ts';
import { versionsNode, type Picked } from './versions.ts';
import { swipeable } from './swipe.ts';

const narrow = matchMedia('(max-width: 759px)');

export interface CardActions {
  merge: (node: HTMLElement, card: Card, swiped: boolean) => void;
  sendBack: (node: HTMLElement, card: Card, about: string | null) => void;
  pick: (node: HTMLElement, card: Card, picked: Picked) => void;
}

function link(href: string, className: string, children: (Node | string)[]): HTMLAnchorElement {
  return el('a', { href, className, target: '_blank', rel: 'noopener noreferrer' }, children);
}

function sizeNode({ url, size }: Card): HTMLElement {
  const node = link(`${url}/files`, 'size', [el('span', { className: 'added', textContent: `+${size.added}` }), el('span', { className: 'removed', textContent: `−${size.removed}` })]);
  node.ariaLabel = `${size.added} lines added and ${size.removed} removed in ${size.files} files. Open the code on GitHub.`;
  return node;
}

export function showRefusal(node: HTMLElement, refused: Refusal | undefined): void {
  node.querySelector('.refused')?.remove();
  if (!refused) return;
  const text = el('span', {}, [el('strong', { textContent: "GitHub didn't merge this. " }), refused.why, ' ', link(refused.url, '', ['Open on GitHub'])]);
  find(node, '.merge-box', HTMLElement).prepend(el('p', { className: 'refused', role: 'alert' }, [icon('alert'), text]));
}

export function placeCard(node: HTMLElement, position: string): void {
  const place = node.querySelector('.position');
  if (place) place.textContent = position;
}

function metaRow(card: Card): HTMLElement {
  return el('div', { className: 'meta' }, [
    sizeNode(card),
    card.into ? el('span', { className: 'label', textContent: `Into ${card.into}` }) : null,
    card.preview ? link(card.preview, 'preview', ['Preview', icon('open')]) : null,
    el('span', { className: 'position' }),
  ]);
}

function headingNode(card: Card): HTMLElement {
  return el('header', { className: 'heading' }, [
    link(card.url, 'repo', [card.repo]),
    el('h1', {}, [card.title, ' ', el('span', { className: 'number', textContent: `#${card.number}` })]),
    metaRow(card),
    card.summary ? el('p', { className: 'summary', textContent: card.summary }) : null,
    card.notice ? el('p', { className: 'notice', textContent: card.notice }) : null,
  ]);
}

export function cardNode(card: Card, actions: CardActions): HTMLElement {
  const node = el('article', { className: 'card', ariaLabel: `${shortName(card)}: ${card.title}`, tabIndex: -1 });
  if (card.proof.versions) {
    node.append(versionsNode(card, card.proof.versions, (picked) => actions.pick(node, card, picked)));
    markCurrent(node);
    return node;
  }
  const merge = (swiped: boolean): void => actions.merge(node, card, swiped);
  const sendBack = (about: string | null): void => actions.sendBack(node, card, about);
  node.append(
    el('div', { className: 'stamp', ariaHidden: 'true' }),
    el('div', { className: 'sheet' }, [el('div', { className: 'context' }, [headingNode(card), factsNode(card), narrow.matches ? resultNode(card) : null]), proofNode(card, sendBack)]),
    el('footer', { className: 'merge-box' }, [
      button('action', [icon('back'), 'Send back'], () => sendBack(null)),
      button('action primary', [icon('merge'), 'Merge'], () => merge(false)),
    ]),
  );
  tapThrough(node);
  swipeable(node, { right: { label: 'Merge', run: () => merge(true) }, left: { label: 'Send back', run: () => sendBack(null) } });
  return node;
}
