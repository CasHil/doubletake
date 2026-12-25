import type { Card } from '../shared/card.ts';
import { shortName } from './cards.ts';
import { el, icon } from './dom.ts';

const rowOf = (card: Card): HTMLElement =>
  el('li', {}, [el('a', { href: card.url, target: '_blank', rel: 'noopener noreferrer' }, [
    icon('waiting'),
    el('span', { className: 'name', textContent: card.title }),
    el('span', { className: 'detail', textContent: `${shortName(card)} · ${card.why}` }),
  ])]);

export const checkingNode = (cards: Card[]): HTMLElement =>
  el('section', { className: 'checking' }, [el('h2', {}, ['Waiting for checks ', el('span', { className: 'counter', textContent: String(cards.length) })]), el('ul', {}, cards.map(rowOf))]);
