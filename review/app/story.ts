import { button, el, find } from './dom.ts';

const BACK = 0.3;
const phone = matchMedia('(max-width: 759px)');

const goTo = (card: Element | null | undefined): void => {
  if (card?.matches('.card, .checking, .message')) card.scrollIntoView({ block: 'start', behavior: 'instant' });
};

const isControl = (target: EventTarget | null): boolean => target instanceof Element && target.closest('a, .play, button:not(.frame)') !== null;

export function tapThrough(card: HTMLElement): void {
  const sheet = find(card, '.sheet', HTMLElement);
  const intro = find(sheet, '.context', HTMLElement);
  const steps = [intro, ...sheet.querySelectorAll<HTMLElement>('.proof > :is(.clips, .page, .text)')];
  const marks = steps.map(() => el('i'));
  let at = 0;
  const show = (to: number): void => {
    at = to;
    card.dataset['step'] = to === 0 ? 'intro' : 'proof';
    steps.forEach((step, i) => step.toggleAttribute('data-off', i !== to));
    marks.forEach((mark, i) => mark.toggleAttribute('data-seen', i <= to));
    sheet.scrollTop = 0;
  };
  const move = (by: 1 | -1): void => {
    if (steps[at + by]) show(at + by);
    else goTo(by === 1 ? card.nextElementSibling : card.previousElementSibling);
  };
  sheet.addEventListener('click', (event) => {
    if (!phone.matches || event.detail === 0 || isControl(event.target)) return;
    event.stopPropagation();
    const { left, width } = sheet.getBoundingClientRect();
    move(event.clientX - left < width * BACK ? -1 : 1);
  }, { capture: true });
  card.prepend(el('div', { className: 'steps' }, [
    button('spoken', ['Previous proof'], () => move(-1)),
    ...marks,
    button('spoken', ['Next proof'], () => move(1)),
  ]));
  show(0);
}
