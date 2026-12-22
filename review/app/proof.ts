import type { Card, CriterionCard, Verdict } from '../shared/card.ts';
import { button, buzz, el, icon } from './dom.ts';
import { takesNode } from './takes.ts';

const WORD: Record<Verdict, string> = { pass: 'Pass', fail: 'Fail', unchecked: 'Unchecked' };
const WITHOUT: Record<Exclude<Card['proof']['kind'], 'results'>, [string, string]> = {
  none: ['No proof', "This repo doesn't record before and after clips."],
  pending: ['No proof yet', 'The clips show up here once they are recorded.'],
  broken: ["The proof can't be read", ''],
};

interface Slide {
  name: string;
  verdict: Verdict | null;
  node: () => HTMLElement;
}

export interface ProofView {
  node: HTMLElement;
  current: () => string;
}

const badge = (verdict: Verdict): HTMLElement => el('span', { className: `badge ${verdict}` }, [icon(verdict), WORD[verdict]]);

const textPanel = (title: string, lines: string[], className = ''): HTMLElement =>
  el('div', { className: `panel ${className}` }, [el('h2', { textContent: title }), ...lines.filter(Boolean).map((line) => el('p', { textContent: line }))]);

function criterionNode(criterion: CriterionCard): HTMLElement {
  const { title, options, verdict, reason } = criterion;
  return el('div', { className: 'criterion' }, [
    el('div', { className: 'claim' }, [badge(verdict), el('h2', { textContent: title }), options.length > 0 ? el('span', { className: 'options', textContent: options.join(', ') }) : null]),
    reason ? el('p', { className: `reason ${verdict}`, textContent: reason }) : null,
    takesNode(criterion),
  ]);
}

function slidesOf({ proof }: Card): Slide[] {
  const { kind, problems, note, criteria } = proof;
  if (kind !== 'results') {
    const [title, text] = WITHOUT[kind];
    return [{ name: title, verdict: null, node: () => textPanel(title, [note ?? text], 'bare') }];
  }
  const slides: Slide[] = criteria.map((criterion) => ({ name: criterion.title, verdict: criterion.verdict, node: () => criterionNode(criterion) }));
  if (note) slides.unshift({ name: 'No visible change', verdict: 'pass', node: () => textPanel('No visible change', [note]) });
  if (problems.length > 0 || slides.length === 0) {
    const lines = problems.length > 0 ? problems : ['The pull request lists no criteria.'];
    slides.unshift({ name: 'Problem with the proof', verdict: 'fail', node: () => textPanel('Problem with the proof', lines, 'fail') });
  }
  return slides;
}

function stepButton(kind: 'previous' | 'next', onClick: () => void): HTMLButtonElement {
  const node = button('step', [icon(kind)], onClick);
  node.ariaLabel = kind === 'previous' ? 'Previous criterion' : 'Next criterion';
  return node;
}

export function proofView(card: Card): ProofView {
  const slides = slidesOf(card);
  const built = new Map<number, HTMLElement>();
  const stage = el('div', { className: 'stage' });
  const counter = el('p', { className: 'counter', role: 'status' });
  const marks = slides.map(({ verdict }) => el('i', { className: verdict ?? 'none' }));
  let at = Math.max(0, slides.findIndex(({ verdict }) => verdict !== 'pass'));
  const show = (to: number): void => {
    at = (to + slides.length) % slides.length;
    const slide = slides[at];
    if (!slide) return;
    const node = built.get(at) ?? slide.node();
    built.set(at, node);
    stage.replaceChildren(node);
    counter.textContent = `${at + 1} of ${slides.length}`;
    marks.forEach((mark, i) => mark.classList.toggle('on', i === at));
  };
  const step = (by: number): void => {
    show(at + by);
    buzz(4);
  };
  show(at);
  const steps = slides.length > 1
    ? el('div', { className: 'steps' }, [el('span', { className: 'marks', ariaHidden: 'true' }, marks), counter, stepButton('previous', () => step(-1)), stepButton('next', () => step(1))])
    : null;
  return { node: el('section', { className: 'proof', ariaLabel: 'Proof' }, [steps, stage]), current: () => slides[at]?.name ?? '' };
}
