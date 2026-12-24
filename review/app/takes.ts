import type { Card, CriterionCard } from '../shared/card.ts';
import { button, calm, el, find } from './dom.ts';

type Side = 'before' | 'after';
type Played = { clip: string | null; held?: boolean | null } | null;
type Pair = Pick<CriterionCard, 'title' | 'options' | 'phone'> & Record<Side, Played> & { close?: boolean };
type Pictures = Record<Side, string | null>;

const VIDEO = /\.(webm|mp4)$/;
const LABEL = { before: 'Before', after: 'After' };
const SIGN = { before: '−', after: '+' };
const zoom = find(document, '#zoom', HTMLDialogElement);
const zoomView = find(zoom, '.zoom-view', HTMLElement);
const flips = [...zoom.querySelectorAll('.flip button')].filter((node) => node instanceof HTMLButtonElement);

function outcomeOf(take: Played): string {
  if (take && take.held === undefined) return '';
  if (take?.held === true) return 'holds';
  return take?.held === false ? "doesn't hold" : "couldn't run";
}

function media(src: string, alt: string, still: boolean): HTMLElement {
  if (VIDEO.test(src)) return el('video', { src, ariaLabel: alt, muted: true, loop: true, autoplay: !still, playsInline: true, controls: false, preload: 'metadata' });
  const image = el('img', { src, alt, draggable: false, decoding: 'async' });
  if (still) image.addEventListener('load', () => image.replaceWith(firstFrame(image, alt)), { once: true });
  return image;
}

function firstFrame(image: HTMLImageElement, alt: string): HTMLCanvasElement {
  const canvas = el('canvas', { width: image.naturalWidth, height: image.naturalHeight, role: 'img', ariaLabel: alt });
  canvas.getContext('2d')?.drawImage(image, 0, 0);
  return canvas;
}

function showSide(side: Side): void {
  zoom.dataset['side'] = side;
  for (const flip of flips) flip.ariaPressed = String(flip.dataset['side'] === side);
}

function open({ title, before, after }: Pair, side: Side, whole = false): void {
  const layers = ([['before', before], ['after', after]] as const).flatMap(([name, take]) => {
    if (!take?.clip) return [];
    const layer = media(take.clip, `${LABEL[name]}: ${title}`, false);
    layer.dataset['side'] = name;
    return [layer];
  });
  zoomView.replaceChildren(...layers);
  find(zoom, '.flip', HTMLElement).hidden = layers.length < 2;
  zoomView.classList.toggle('whole', whole);
  showSide(side);
  zoom.showModal();
  zoomView.scrollTo(0, 0);
}

for (const flip of flips) flip.addEventListener('click', () => showSide(flip.dataset['side'] === 'before' ? 'before' : 'after'));
find(zoom, '.close', HTMLButtonElement).addEventListener('click', () => zoom.close());
zoomView.addEventListener('click', () => { if (zoomView.childElementCount > 1) showSide(zoom.dataset['side'] === 'before' ? 'after' : 'before'); });
zoom.addEventListener('close', () => zoomView.replaceChildren());

function frame(criterion: Pair, side: Side, take: Played): HTMLElement {
  if (!take?.clip) return el('div', { className: 'frame empty-frame' }, [el('p', { textContent: 'No clip' })]);
  const still = calm();
  const shown = media(take.clip, `${LABEL[side]}: ${criterion.title}`, still);
  const tile = button('frame', [shown, still ? el('span', { className: 'play', textContent: 'Tap to play' }) : null], () => open(criterion, side));
  tile.ariaLabel = `Enlarge the ${side} clip`;
  shown.addEventListener('error', () => tile.replaceWith(el('div', { className: 'frame empty-frame' }, [el('p', { textContent: "This clip didn't load" })])));
  return tile;
}

function takeNode(criterion: Pair, side: Side, branch: string): HTMLElement {
  const take = criterion[side];
  return el('figure', { className: `take ${side}` }, [
    el('figcaption', {}, [
      el('span', { className: 'sign', ariaHidden: 'true', textContent: SIGN[side] }),
      el('b', { textContent: LABEL[side] }),
      el('code', { textContent: branch }),
      el('span', { className: 'outcome', textContent: outcomeOf(take) }),
    ]),
    frame(criterion, side, take),
  ]);
}

const pairOf = (title: string, { before, after }: Pictures): Pair => ({ title, options: [], phone: false, before: { clip: before }, after: { clip: after } });

export const enlarge = (title: string, pictures: Pictures): void => open(pairOf(title, pictures), 'after', true);

export const picturesNode = ({ title, close, phone, before, after }: Pictures & Required<Pick<Pair, 'title' | 'close' | 'phone'>>, branches: Pick<Card, 'base' | 'head'>): HTMLElement =>
  takesNode({ ...pairOf(title, { before, after }), phone: phone && !close, close }, branches);

export function takesNode(criterion: Pair, { base, head }: Pick<Card, 'base' | 'head'>): HTMLElement {
  const onlyAfter = criterion.before === null && criterion.options.includes('kept');
  const sides: Side[] = onlyAfter ? ['after'] : ['before', 'after'];
  return el('div', { className: `takes${criterion.phone ? ' phone' : ''}${criterion.close ? ' close-up' : ''}` }, sides.map((side) => takeNode(criterion, side, side === 'before' ? base : head)));
}
