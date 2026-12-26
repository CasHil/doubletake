import type { Card, CriterionCard } from '../shared/card.ts';
import { button, calm, el, find, icon, morph, switcher } from './dom.ts';
import { compareNode } from './compare.ts';
import { loadInTurn } from './preload.ts';

type Side = 'before' | 'after';
type Played = { clip: string | null; held?: boolean | null } | null;
type Pair = Pick<CriterionCard, 'title' | 'options' | 'phone'> & Record<Side, Played> & { close?: boolean };
type Pictures = Record<Side, string | null>;

const VIDEO = /\.(webm|mp4)$/;
const LABEL = { before: 'Before', after: 'After' };
const SIGN = { before: '−', after: '+' };
const zoom = find(document, '#zoom', HTMLDialogElement);
const zoomView = find(zoom, '.zoom-view', HTMLElement);
const SIDES: Side[] = ['before', 'after'];
const flip = switcher('Show', SIDES.map((side) => LABEL[side]), (at) => { zoom.dataset['side'] = SIDES[at]; });
let opened: HTMLElement | undefined;

function outcomeOf(take: Played): string {
  if (take && take.held === undefined) return '';
  if (take?.held === true) return 'holds';
  return take?.held === false ? "doesn't hold" : "couldn't run";
}

function media(src: string, alt: string, still: boolean): HTMLImageElement | HTMLVideoElement {
  if (VIDEO.test(src)) return el('video', { ariaLabel: alt, muted: true, loop: true, autoplay: !still, playsInline: true, controls: false, preload: 'metadata' });
  const image = el('img', { alt, draggable: false, decoding: 'async' });
  if (still) image.addEventListener('load', () => image.replaceWith(firstFrame(image, alt)), { once: true });
  return image;
}

function firstFrame(image: HTMLImageElement, alt: string): HTMLCanvasElement {
  const canvas = el('canvas', { width: image.naturalWidth, height: image.naturalHeight, role: 'img', ariaLabel: alt });
  canvas.getContext('2d')?.drawImage(image, 0, 0);
  return canvas;
}

const layerOn = (): HTMLElement | undefined => [...zoomView.children].filter((node) => node instanceof HTMLElement).find((node) => zoomView.childElementCount < 2 || node.dataset['side'] === zoom.dataset['side']);

function open({ title, before, after }: Pair, side: Side, from?: HTMLElement): void {
  const layers = SIDES.flatMap((name) => {
    const take = name === 'before' ? before : after;
    if (!take?.clip) return [];
    const layer = media(take.clip, `${LABEL[name]}: ${title}`, false);
    layer.src = take.clip;
    layer.dataset['side'] = name;
    return [layer];
  });
  opened = from;
  void morph(from, () => {
    zoomView.replaceChildren(...layers);
    flip.node.hidden = layers.length < 2;
    zoomView.classList.toggle('whole', from === undefined);
    flip.pick(SIDES.indexOf(side));
    zoom.showModal();
    zoomView.scrollTo(0, 0);
    return layerOn();
  });
}

const shut = (): void => void morph(layerOn(), () => {
  zoom.close();
  return opened?.isConnected ? opened : undefined;
});

find(zoom, '.zoom-bar', HTMLElement).prepend(flip.node);
find(zoom, '.close', HTMLButtonElement).addEventListener('click', shut);
zoom.addEventListener('cancel', (event) => { event.preventDefault(); shut(); });
zoomView.addEventListener('click', () => { if (zoomView.childElementCount > 1) flip.pick(zoom.dataset['side'] === 'before' ? 1 : 0); });
zoom.addEventListener('close', () => zoomView.replaceChildren());

function frame(criterion: Pair, side: Side, take: Played): HTMLElement {
  if (!take?.clip) return el('div', { className: 'frame empty-frame' }, [el('p', { textContent: 'No clip' })]);
  const still = calm();
  const shown = media(take.clip, `${LABEL[side]}: ${criterion.title}`, still);
  loadInTurn(shown, take.clip);
  const tile = button('frame', [shown, still ? el('span', { className: 'play', textContent: 'Tap to play' }) : null], () => open(criterion, side, tile));
  tile.ariaLabel = `Enlarge the ${side} clip`;
  shown.addEventListener('error', () => tile.replaceWith(el('div', { className: 'frame empty-frame' }, [el('p', { textContent: "This clip didn't load" })])));
  return tile;
}

function enlargeButton(criterion: Pair, side: Side, shown: HTMLElement): HTMLElement {
  const node = button('enlarge', [icon('enlarge')], () => open(criterion, side, shown));
  node.ariaLabel = `Show the ${side} picture on the whole screen`;
  return node;
}

function takeNode(criterion: Pair, side: Side, branch: string): HTMLElement {
  const take = criterion[side];
  const shown = frame(criterion, side, take);
  return el('figure', { className: `take ${side}` }, [
    el('figcaption', {}, [
      el('span', { className: 'sign', ariaHidden: 'true', textContent: SIGN[side] }),
      el('b', { textContent: LABEL[side] }),
      el('code', { textContent: branch }),
      el('span', { className: 'outcome', textContent: outcomeOf(take) }),
      take?.clip ? enlargeButton(criterion, side, shown) : null,
    ]),
    shown,
  ]);
}

const pairOf = (title: string, { before, after }: Pictures): Pair => ({ title, options: [], phone: false, before: { clip: before }, after: { clip: after } });

export const enlarge = (title: string, pictures: Pictures): void => open(pairOf(title, pictures), 'after');

export const picturesNode = ({ title, close, phone, before, after }: Pictures & Required<Pick<Pair, 'title' | 'close' | 'phone'>>, branches: Pick<Card, 'base' | 'head'>): HTMLElement =>
  takesNode({ ...pairOf(title, { before, after }), phone: phone && !close, close }, branches);

const ANIMATED = /\.webp(\?|$)/;
const onPhone = matchMedia('(max-width: 759px)');

function comparable({ title, close, phone, before, after }: Pair): HTMLElement | null {
  if (!onPhone.matches || calm() || close || !before?.clip || !after?.clip) return null;
  if (!ANIMATED.test(before.clip) || !ANIMATED.test(after.clip)) return null;
  const sides = { before: { clip: before.clip, outcome: outcomeOf(before) }, after: { clip: after.clip, outcome: outcomeOf(after) } };
  return compareNode({ title, phone, ...sides }, (side, from) => open({ title, options: [], phone, before, after }, side, from));
}

export function takesNode(criterion: Pair, { base, head }: Pick<Card, 'base' | 'head'>): HTMLElement {
  const compared = comparable(criterion);
  if (compared) return compared;
  const onlyAfter = criterion.before === null && criterion.options.includes('kept');
  const sides: Side[] = onlyAfter ? ['after'] : SIDES;
  return el('div', { className: `takes${criterion.phone ? ' phone' : ''}${criterion.close ? ' close-up' : ''}` }, sides.map((side) => takeNode(criterion, side, side === 'before' ? base : head)));
}
