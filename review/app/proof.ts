import type { Card, CriterionCard, PageCard, Verdict } from '../shared/card.ts';
import { countsOf } from './cards.ts';
import { button, el, icon, type IconName } from './dom.ts';
import { picturesNode, takesNode } from './takes.ts';
import { textNodes } from './text.ts';

const ACTION = 'https://github.com/CasHil/doubletake';
const WORD: Record<Verdict, string> = { pass: 'Proven', fail: 'Failed', unchecked: 'Unchecked' };

export type SendBack = (about: string) => void;

const blank = (name: IconName, title: string, children: (Node | string)[]): HTMLElement =>
  el('div', { className: 'blank' }, [icon(name), el('h3', { textContent: title }), el('p', {}, children)]);

const flash = (verdict: Verdict, text: string): HTMLElement => el('p', { className: `flash ${verdict}` }, [icon(verdict), el('span', { textContent: text })]);

function criterionNode(card: Card, criterion: CriterionCard, sendBack: SendBack): HTMLElement {
  const { title, options, verdict, reason } = criterion;
  const comment = button('comment', [icon('comment')], () => sendBack(title));
  comment.ariaLabel = `Send back about: ${title}`;
  comment.title = 'Send back about this';
  return el('article', { className: 'criterion' }, [
    el('header', {}, [
      el('span', { className: `verdict ${verdict}`, role: 'img', ariaLabel: WORD[verdict], title: WORD[verdict] }, [icon(verdict)]),
      el('h3', { textContent: title }),
      ...options.map((option) => el('span', { className: 'label', textContent: option })),
      comment,
    ]),
    reason ? flash(verdict, reason) : null,
    takesNode(criterion, card),
  ]);
}

function pageNode(card: Card, page: PageCard): HTMLElement {
  return el('article', { className: 'criterion' }, [
    el('header', {}, [
      el('span', { className: 'verdict unchecked', role: 'img', ariaLabel: 'Looks different', title: 'Looks different' }, [icon('alert')]),
      el('h3', {}, [el('code', { textContent: page.path })]),
      ...page.options.map((option) => el('span', { className: 'label', textContent: option })),
    ]),
    picturesNode(page, card),
  ]);
}

function pagesNode(card: Card): HTMLElement[] {
  const { pages } = card.proof;
  const different = pages.filter(({ look }) => look === 'different');
  if (different.length === 0) return [];
  const count = el('span', { textContent: `${different.length} of ${pages.length} look different` });
  return [el('header', { className: 'bar' }, [el('h2', { textContent: 'Pages' }), count]), ...different.map((page) => pageNode(card, page))];
}

function criteriaNodes(card: Card, sendBack: SendBack): HTMLElement[] {
  const { note, problems, criteria } = card.proof;
  const missing = criteria.length === 0 && !note && problems.length === 0 ? ['The pull request lists no criteria.'] : [];
  return [
    ...[...problems, ...missing].map((problem) => flash('fail', problem)),
    ...(note ? [blank('pass', 'No visible change', [note])] : []),
    ...criteria.map((criterion) => criterionNode(card, criterion, sendBack)),
  ];
}

const nothingYet = (): HTMLElement => {
  const link = el('a', { href: ACTION, target: '_blank', rel: 'noopener noreferrer', textContent: 'Add the Doubletake action' });
  return blank('clip', 'No proof recorded', [link, ' to this repository to see every change before and after.']);
};

const INSIDE: Record<Card['proof']['kind'], (card: Card, sendBack: SendBack) => HTMLElement[]> = {
  pending: () => [blank('clip', 'No proof yet', ['The clips show up here once they are recorded.'])],
  broken: ({ proof }) => [flash('fail', proof.note ?? "The proof can't be read.")],
  none: () => [nothingYet()],
  text: textNodes,
  checks: ({ proof }) => [blank('pass', 'Proven by its checks', [`Passed: ${proof.note}. In this repository they count as proof.`])],
  results: criteriaNodes,
};

export function proofNode(card: Card, sendBack: SendBack): HTMLElement {
  const { criteria } = card.proof;
  const squares = el('span', { className: 'squares', ariaHidden: 'true' }, criteria.map(({ verdict }) => el('i', { className: verdict })));
  const bar = criteria.length > 0 ? el('header', { className: 'bar' }, [el('h2', { textContent: 'Proof' }), el('span', { textContent: countsOf(card) }), squares]) : null;
  return el('section', { className: 'proof', ariaLabel: 'Proof' }, [bar, ...INSIDE[card.proof.kind](card, sendBack), ...pagesNode(card)]);
}
