import type { Card } from '../shared/card.ts';
import { el, find } from './dom.ts';
import { loadNow } from './preload.ts';
import { resultNode } from './result.ts';

export interface Decided {
  card: Card;
  how: 'approved' | 'sent back' | 'picked';
}

const SHELF = 3;

const counted = (count: number, what: string): string[] => (count > 0 ? [`${count} ${what}`] : []);

export function finishedNode(decided: Decided[]): HTMLElement {
  const merged = decided.filter(({ how }) => how === 'approved');
  const said = (['approved', 'sent back', 'picked'] as const).flatMap((how) => counted(decided.filter((one) => one.how === how).length, how)).join(', ');
  const pictures = merged.map(({ card }) => resultNode(card)).filter((node) => node !== null).slice(-SHELF);
  const node = el('section', { className: 'message finished' }, [
    find(document, '#bar .eyes', SVGSVGElement).cloneNode(true),
    el('h1', { textContent: said ? "That's everything" : 'Nothing to review' }),
    el('p', { textContent: `${said ? `${said}. ` : ''}A pull request shows up here once it is ready for you. One that fails or conflicts stays on GitHub until it is fixed.` }),
    pictures.length > 0 ? el('div', { className: 'shelf' }, pictures) : null,
  ]);
  loadNow(node);
  return node;
}
