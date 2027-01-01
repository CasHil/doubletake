import type { Card, CriterionCard } from '../shared/card.ts';
import { button, calm, el, find, icon, morph, switcher } from './dom.ts';
import { canvasLike, keepFilm, pausable, showNow } from './film.ts';
import { halvesInTurn, halvesOf, type Halves, type Side } from './halves.ts';
import { isPaused, pauseButton } from './pause.ts';
import { isVideo, loadInTurn } from './preload.ts';

type Played = { clip: string | null; held?: boolean | null } | null;
type Pair = Pick<CriterionCard, 'title' | 'options' | 'phone'> & Record<Side, Played> & { close?: boolean; both?: string | null };
type Pictures = Record<Side, string | null>;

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
  if (isVideo(src)) {
    const video = el('video', { ariaLabel: alt, muted: true, loop: true, autoplay: !still && !isPaused(), playsInline: true, controls: false, preload: 'metadata' });
    if (!still) video.dataset['moves'] = '';
    return video;
  }
  const image = el('img', { alt, draggable: false, decoding: 'async' });
  if (still) stopAtFirstFrame(image);
  return image;
}

const stopAtFirstFrame = (image: HTMLImageElement): void => image.addEventListener('load', () => image.replaceWith(canvasLike(image, image, { width: image.naturalWidth, height: image.naturalHeight })), { once: true });

const layerOn = (): HTMLElement | undefined => [...zoomView.children].filter((node) => node instanceof HTMLElement).find((node) => zoomView.childElementCount < 2 || node.dataset['side'] === zoom.dataset['side']);

function layersOf({ title, both, ...takes }: Pair): (HTMLImageElement | HTMLVideoElement)[] {
  if (both) return Object.values(halvesOf(both, title));
  return SIDES.flatMap((side) => {
    const src = takes[side]?.clip;
    if (!src) return [];
    const layer = Object.assign(media(src, `${LABEL[side]}: ${title}`, false), { src });
    layer.dataset['side'] = side;
    return [layer];
  });
}

function playOnWholeScreen(layer: HTMLImageElement): void {
  pausable(layer, layer.getAttribute('src') ?? '');
  showNow(layer);
}

function open(pair: Pair, side: Side, from?: HTMLElement): void {
  const layers = layersOf(pair);
  opened = from;
  void morph(from, () => {
    zoomView.replaceChildren(...layers);
    for (const layer of layers) if (layer instanceof HTMLImageElement) playOnWholeScreen(layer);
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

find(zoom, '.zoom-bar', HTMLElement).prepend(flip.node, pauseButton());
find(zoom, '.close', HTMLButtonElement).addEventListener('click', shut);
zoom.addEventListener('cancel', (event) => { event.preventDefault(); shut(); });
zoomView.addEventListener('click', () => { if (zoomView.childElementCount > 1) flip.pick(zoom.dataset['side'] === 'before' ? 1 : 0); });
zoom.addEventListener('close', () => zoomView.replaceChildren());

function pictureOf({ title, ...takes }: Pair, side: Side, halves: Halves | null): HTMLImageElement | HTMLVideoElement | null {
  if (halves) return halves[side];
  const src = takes[side]?.clip;
  if (!src) return null;
  const picture = media(src, `${LABEL[side]}: ${title}`, calm());
  loadInTurn(picture, src, (bytes) => {
    keepFilm(src, bytes);
    if (picture instanceof HTMLImageElement && !calm()) pausable(picture, src);
  });
  return picture;
}

function frame(criterion: Pair, side: Side, shown: HTMLImageElement | HTMLVideoElement | null): HTMLElement {
  if (!shown) return el('div', { className: 'frame empty-frame' }, [el('p', { textContent: 'No clip' })]);
  const still = calm();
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

function takeNode(criterion: Pair, side: Side, { branch, halves }: { branch: string; halves: Halves | null }): HTMLElement {
  const picture = pictureOf(criterion, side, halves);
  const shown = frame(criterion, side, picture);
  return el('figure', { className: `take ${side}` }, [
    el('figcaption', {}, [
      el('span', { className: 'sign', ariaHidden: 'true', textContent: SIGN[side] }),
      el('b', { textContent: LABEL[side] }),
      el('code', { textContent: branch }),
      el('span', { className: 'outcome', textContent: outcomeOf(criterion[side]) }),
      picture ? enlargeButton(criterion, side, shown) : null,
    ]),
    shown,
  ]);
}

const pairOf = (title: string, { before, after }: Pictures): Pair => ({ title, options: [], phone: false, before: { clip: before }, after: { clip: after } });

export const enlarge = (title: string, pictures: Pictures): void => open(pairOf(title, pictures), 'after');

export const picturesNode = ({ title, close, phone, before, after }: Pictures & Required<Pick<Pair, 'title' | 'close' | 'phone'>>, branches: Pick<Card, 'base' | 'head'>): HTMLElement =>
  takesNode({ ...pairOf(title, { before, after }), phone: phone && !close, close }, branches);

function halvesFor({ both, title }: Pair): Halves | null {
  if (!both) return null;
  const halves = halvesInTurn(both, title, calm());
  if (calm()) for (const half of Object.values(halves)) stopAtFirstFrame(half);
  return halves;
}

export function takesNode(criterion: Pair, { base, head }: Pick<Card, 'base' | 'head'>): HTMLElement {
  const halves = halvesFor(criterion);
  const onlyAfter = criterion.before === null && criterion.options.includes('kept');
  const sides: Side[] = onlyAfter ? ['after'] : SIDES;
  return el('div', { className: `takes${criterion.phone ? ' phone' : ''}${criterion.close ? ' close-up' : ''}${halves ? ' both' : ''}` }, sides.map((side) => takeNode(criterion, side, { halves, branch: side === 'before' ? base : head })));
}
