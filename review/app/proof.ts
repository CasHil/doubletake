import type { Card, CriterionCard, Verdict } from '../shared/card.ts';
import { button, el, icon, type IconName } from './dom.ts';
import { endNode, pagesNode } from './pages.ts';
import { takesNode } from './takes.ts';
import { textNodes } from './text.ts';

const ACTION = 'https://github.com/CasHil/doubletake';
const WORD: Record<Verdict, string> = { pass: 'Proven', fail: 'Failed', unchecked: 'Unchecked' };

export type SendBack = (about: string) => void;

const blank = (name: IconName, title: string, children: (Node | string)[]): HTMLElement =>
  el('div', { className: 'blank' }, [icon(name), el('h3', { textContent: title }), el('p', {}, children)]);

const flash = (verdict: Verdict, text: string): HTMLElement => el('p', { className: `flash ${verdict}` }, [icon(verdict), el('span', { textContent: text })]);

function criterionNode(card: Card, criterion: CriterionCard, sendBack: SendBack): HTMLElement {
  const { title, options, verdict, reason, end } = criterion;
  const comment = button('comment', [icon('comment')], () => sendBack(title));
  comment.ariaLabel = `Send back about: ${title}`;
  comment.title = 'Send back about this';
  return el('article', { className: 'criterion clips' }, [
    el('header', {}, [
      el('span', { className: `verdict ${verdict}`, role: 'img', ariaLabel: WORD[verdict], title: WORD[verdict] }, [icon(verdict)]),
      el('h3', { textContent: title }),
      ...options.map((option) => el('span', { className: 'label', textContent: option })),
      comment,
    ]),
    reason ? flash(verdict, reason) : null,
    end?.look === 'unchecked' && end.reason ? flash('unchecked', end.reason) : null,
    takesNode(criterion, card),
  ]);
}

function criteriaNodes(card: Card, sendBack: SendBack): HTMLElement[] {
  const { note, problems, criteria } = card.proof;
  const missing = criteria.length === 0 && !note && problems.length === 0 ? ['The pull request lists no criteria.'] : [];
  return [
    ...[...problems, ...missing].map((problem) => flash('fail', problem)),
    ...(note ? [blank('pass', 'No visible change', [note.replace(/^./u, (first) => first.toUpperCase())])] : []),
    ...criteria.flatMap((criterion) => [criterionNode(card, criterion, sendBack), endNode(criterion, card)]).filter((node) => node !== null),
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
  versions: () => [blank('clip', 'Which version do you want?', ['They are in the comment on the pull request.'])],
  text: textNodes,
  checks: ({ proof }) => [blank('pass', 'Proven by its checks', [`Passed: ${proof.note}. In this repository they count as proof.`])],
  results: criteriaNodes,
};

export function proofNode(card: Card, sendBack: SendBack): HTMLElement {
  const node = el('section', { className: 'proof', ariaLabel: 'Proof' }, [...INSIDE[card.proof.kind](card, sendBack), ...pagesNode(card)]);
  const titles = [...node.querySelectorAll('.clips h3, .page h3')];
  if (titles.length > 1) for (const [i, title] of titles.entries()) title.prepend(el('small', { textContent: `Proof ${i + 1} of ${titles.length}` }));
  return node;
}
