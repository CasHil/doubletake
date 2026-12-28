import { el } from './dom.ts';
import { clipInTurn, lasts, lengthOf } from './preload.ts';

export type Side = 'before' | 'after';
export type Halves = Record<Side, HTMLImageElement>;

function half(side: Side, title: string): HTMLImageElement {
  const image = el('img', { className: `half ${side}`, alt: `${side === 'before' ? 'Before' : 'After'}: ${title}`, draggable: false });
  image.dataset['side'] = side;
  image.addEventListener('load', () => image.style.setProperty('--shape', String((2 * image.naturalWidth) / image.naturalHeight)));
  return image;
}

function show({ before, after }: Halves, src: string): void {
  before.src = src;
  after.src = src;
}

const emptyHalves = (title: string): Halves => ({ before: half('before', title), after: half('after', title) });

export function halvesOf(src: string, title: string): Halves {
  const halves = emptyHalves(title);
  show(halves, src);
  return halves;
}

function startWhenSeen(halves: Halves, clip: Blob): void {
  let playing = halves.before.src;
  new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) return;
    const last = playing;
    playing = URL.createObjectURL(clip);
    show(halves, playing);
    void halves.after.decode().catch(() => undefined).then(() => URL.revokeObjectURL(last));
  }).observe(halves.before);
}

export function halvesInTurn(src: string, title: string, still: boolean): Halves {
  const halves = emptyHalves(title);
  const loaded = clipInTurn(halves.before, src);
  lasts(halves.before, loaded.then((bytes) => (bytes ? lengthOf(bytes) : 0)));
  void loaded.then((bytes) => {
    if (!bytes) {
      show(halves, src);
      return;
    }
    const clip = new Blob([bytes], { type: 'image/webp' });
    show(halves, URL.createObjectURL(clip));
    if (!still) startWhenSeen(halves, clip);
  });
  return halves;
}
