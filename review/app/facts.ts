import type { Card, Fact } from '../shared/card.ts';
import { el, icon } from './dom.ts';

const SPOKEN: Record<Fact['kind'], string> = { care: 'Look at this', good: 'Fine', unknown: 'Not checked' };

const mark = (kind: Fact['kind']): HTMLElement =>
  el('span', { className: 'mark', role: 'img', ariaLabel: SPOKEN[kind], title: SPOKEN[kind] }, [icon(kind === 'good' ? 'check' : kind === 'care' ? 'alert' : 'unchecked')]);

const rowOf = ({ kind, label, detail }: Fact): HTMLElement =>
  el('li', { className: kind }, [mark(kind), el('strong', { textContent: label }), detail ? el('span', { className: 'detail', textContent: detail }) : null]);

const chipOf = ({ kind, label, detail }: Fact): HTMLElement => el('li', { title: detail ?? '' }, [mark(kind), label]);

export function careNode({ facts }: Card): HTMLElement | null {
  const care = facts.filter(({ kind, label }) => kind === 'care' && !label.includes('look')).map(({ label }) => label);
  return care.length > 0 ? el('p', { className: 'care-line' }, [icon('alert'), el('span', { textContent: care.join(' · ') })]) : null;
}

export function factsNode({ facts }: Card): HTMLElement {
  const of = (kind: Fact['kind']): Fact[] => facts.filter((fact) => fact.kind === kind);
  const [open, settled] = [[...of('care'), ...of('unknown')], of('good')];
  return el('section', { className: 'facts', ariaLabel: 'Before you merge' }, [
    el('h2', { textContent: 'Also checked' }),
    open.length > 0 ? el('ul', { className: 'open' }, open.map(rowOf)) : null,
    settled.length > 0 ? el('ul', { className: 'settled' }, settled.map(chipOf)) : null,
  ]);
}
