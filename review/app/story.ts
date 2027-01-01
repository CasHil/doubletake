import { button, el, find } from './dom.ts';
import { pauseButton } from './pause.ts';
import { loadNow, longest } from './preload.ts';

const BACK = 0.3;
const HOLD_MS = 300;
const LEAST_MS = 5000;
const MOST_MS = 30_000;
const PER_WORD_MS = 220;
const phone = matchMedia('(max-width: 759px)');

const goTo = (card: Element | null | undefined): void => {
  if (card?.matches('.card, .checking, .message')) card.scrollIntoView({ block: 'start', behavior: 'instant' });
};

const isControl = (target: EventTarget | null): boolean => target instanceof Element && target.closest('a, input, .play, button:not(.frame)') !== null;

const isEnlarge = (target: EventTarget | null): boolean => target instanceof Element && target.closest('.enlarge') !== null;

const readingTime = (step: HTMLElement): number => Math.min(MOST_MS, Math.max(LEAST_MS, step.innerText.split(/\s+/).length * PER_WORD_MS));

const onScreen = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) target.toggleAttribute('data-current', isIntersecting);
}, { threshold: 0.9 });

export const markCurrent = (card: HTMLElement): void => onScreen.observe(card);

function holdable(card: HTMLElement, sheet: HTMLElement): () => boolean {
  const touch = { from: 0, to: 0 };
  const release = (): void => { delete card.dataset['held']; };
  sheet.addEventListener('pointerdown', ({ timeStamp }) => {
    touch.from = timeStamp;
    card.dataset['held'] = 'yes';
  });
  sheet.addEventListener('pointerup', ({ timeStamp }) => { touch.to = timeStamp; });
  for (const type of ['pointerup', 'pointercancel']) sheet.addEventListener(type, release);
  sheet.addEventListener('contextmenu', (event) => { if (phone.matches && !isControl(event.target)) event.preventDefault(); });
  return () => touch.to - touch.from > HOLD_MS;
}

export function tapThrough(card: HTMLElement): void {
  const sheet = find(card, '.sheet', HTMLElement);
  const intro = find(sheet, '.context', HTMLElement);
  const steps = [intro, ...sheet.querySelectorAll<HTMLElement>('.proof > :is(.clips, .page, .text)')];
  const marks = steps.map(() => el('i'));
  let at = 0;
  const run = async (step: HTMLElement, mark: HTMLElement): Promise<void> => {
    const length = await longest(step);
    if (steps[at] !== step || at === steps.length - 1) return;
    mark.style.setProperty('--time', `${Math.max(length, readingTime(step))}ms`);
    mark.dataset['running'] = sheet.scrollHeight > sheet.clientHeight + 1 ? 'no' : 'yes';
  };
  const show = (to: number): void => {
    at = to;
    card.dataset['step'] = to === 0 ? 'intro' : 'proof';
    steps.forEach((step, i) => step.toggleAttribute('data-off', i !== to));
    for (const [i, mark] of marks.entries()) {
      mark.toggleAttribute('data-seen', i < to || to === steps.length - 1);
      delete mark.dataset['running'];
    }
    sheet.scrollTop = 0;
    const [step, mark] = [steps[to], marks[to]];
    loadNow(step);
    loadNow(steps[to + 1]);
    if (step && mark) void run(step, mark);
  };
  const move = (by: 1 | -1): void => {
    if (steps[at + by]) show(at + by);
    else goTo(by === 1 ? card.nextElementSibling : card.previousElementSibling);
  };
  const wasHeld = holdable(card, sheet);
  sheet.addEventListener('input', () => { delete marks[at]?.dataset['running']; });
  sheet.addEventListener('click', (event) => {
    if (isControl(event.target) && !isEnlarge(event.target)) delete marks[at]?.dataset['running'];
    if (!phone.matches || event.detail === 0 || isControl(event.target)) return;
    event.stopPropagation();
    if (wasHeld()) return;
    const { left, width } = sheet.getBoundingClientRect();
    move(event.clientX - left < width * BACK ? -1 : 1);
  }, { capture: true });
  const bar = el('div', { className: 'steps' }, [
    button('spoken', ['Previous proof'], () => move(-1)),
    ...marks,
    button('spoken', ['Next proof'], () => move(1)),
    pauseButton(),
  ]);
  bar.addEventListener('animationend', () => { if (at < steps.length - 1) show(at + 1); });
  card.prepend(bar);
  markCurrent(card);
  queueMicrotask(() => show(0));
}
