import type { Card, Fact } from '../shared/card.ts';
import { el, icon, type IconName } from './dom.ts';

const ICON: Record<Fact['kind'], IconName> = { care: 'alert', good: 'check', unknown: 'unchecked' };
const SPOKEN: Record<Fact['kind'], string> = { care: 'Look at this', good: 'Fine', unknown: 'Not checked' };

const rows = (facts: Fact[]): HTMLElement =>
  el('ul', {}, facts.map(({ kind, text }) => el('li', { className: kind }, [
    el('span', { role: 'img', ariaLabel: SPOKEN[kind], title: SPOKEN[kind] }, [icon(ICON[kind])]),
    el('span', { textContent: text }),
  ])));

function countFacts(facts: Fact[]): string {
  const count = (kind: Fact['kind']): number => facts.filter((fact) => fact.kind === kind).length;
  return [[count('good'), 'fine'], [count('unknown'), 'not checked']].flatMap(([n, word]) => (n ? [`${n} ${word}`] : [])).join(', ');
}

export function factsNode({ facts }: Card): HTMLElement {
  const care = facts.filter(({ kind }) => kind === 'care');
  const rest = facts.filter(({ kind }) => kind !== 'care').toSorted((a, b) => Number(a.kind === 'good') - Number(b.kind === 'good'));
  return el('section', { className: 'facts', ariaLabel: 'Before you merge' }, [
    el('h2', { textContent: 'Before you merge' }),
    care.length > 0 ? rows(care) : null,
    rest.length > 0 ? el('details', {}, [el('summary', { textContent: countFacts(rest) }), rows(rest)]) : null,
  ]);
}
