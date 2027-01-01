import { el } from './dom.ts';
import { isPaused, onPause } from './pause.ts';
import { lastsAsLongAs, lengthOf } from './preload.ts';

type Draw = (picture: VideoFrame) => void;

interface Film {
  show: (image: HTMLImageElement) => void;
  hide: (canvas: HTMLCanvasElement) => void;
}

const FOREVER = 1e9;
const MICROSECONDS = 1000;
const films = new Map<string, Film>();
const ownerOf = new WeakMap<Element, Film>();

export const canFreeze = (): boolean => 'ImageDecoder' in window;

export function canvasLike(image: HTMLImageElement, picture: CanvasImageSource, { width, height }: { width: number; height: number }, part: 'seen' | 'all' = 'seen'): HTMLCanvasElement {
  const half = part === 'seen' && image.classList.contains('half');
  const canvas = el('canvas', { className: part === 'seen' ? image.className : '', width, height: half ? height / 2 : height, ...(image.alt ? { role: 'img', ariaLabel: image.alt } : { ariaHidden: 'true' }) });
  canvas.style.cssText = image.style.cssText;
  canvas.style.setProperty('--shape', String(canvas.width / canvas.height));
  Object.assign(canvas.dataset, image.dataset);
  drawOn(canvas, picture);
  return canvas;
}

function drawOn(canvas: HTMLCanvasElement, picture: CanvasImageSource): void {
  const lower = canvas.classList.contains('half') && canvas.classList.contains('after');
  canvas.getContext('2d')?.drawImage(picture, 0, lower ? -canvas.height : 0);
}

const sizeOf = ({ displayWidth, displayHeight }: VideoFrame): { width: number; height: number } => ({ width: displayWidth, height: displayHeight });

function startClock(signal: AbortSignal): (due: number) => Promise<void> {
  const clock = new Animation(new KeyframeEffect(null, null, { duration: FOREVER }));
  const follow = (): void => { if (isPaused()) clock.pause(); else clock.play(); };
  follow();
  onPause(follow, { signal });
  signal.addEventListener('abort', () => clock.cancel());
  return async (due) => new Promise((resolve) => {
    const look = (): void => {
      if (signal.aborted || (!isPaused() && Number(clock.currentTime) >= due)) resolve();
      else requestAnimationFrame(look);
    };
    look();
  });
}

async function* pictures(decoder: ImageDecoder): AsyncGenerator<VideoFrame> {
  const { frameCount = 0, repetitionCount = 0 } = decoder.tracks.selectedTrack ?? {};
  for (let round = 0; round <= repetitionCount; round += 1) {
    for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) yield (await decoder.decode({ frameIndex })).image;
  }
}

async function play(data: ArrayBuffer, draw: Draw, signal: AbortSignal): Promise<void> {
  const decoder = new ImageDecoder({ data, type: 'image/webp' });
  signal.addEventListener('abort', () => decoder.close());
  await Promise.all([decoder.tracks.ready, decoder.completed]);
  const until = startClock(signal);
  let due = 0;
  for await (const picture of pictures(decoder)) {
    if (due > 0) await until(due);
    if (signal.aborted) {
      picture.close();
      return;
    }
    draw(picture);
    due += (picture.duration ?? 0) / MICROSECONDS;
  }
}

function filmOf(bytes: ArrayBuffer): Film {
  const waiting = new Set<HTMLImageElement>();
  const screens = new Map<HTMLCanvasElement, HTMLImageElement>();
  let playing: AbortController | null = null;
  let now: VideoFrame | null = null;
  const swap = (image: HTMLImageElement, picture: VideoFrame): void => {
    const canvas = canvasLike(image, picture, sizeOf(picture));
    canvas.dataset['moves'] = '';
    lastsAsLongAs(canvas, image);
    screens.set(canvas, image);
    ownerOf.set(canvas, film);
    image.replaceWith(canvas);
    inView.unobserve(image);
    inView.observe(canvas);
  };
  const draw = (picture: VideoFrame): void => {
    now?.close();
    now = picture;
    for (const canvas of screens.keys()) drawOn(canvas, picture);
    for (const image of waiting) swap(image, picture);
    waiting.clear();
  };
  const film: Film = {
    show: (image) => {
      if (now) swap(image, now);
      else waiting.add(image);
      if (playing) return;
      playing = new AbortController();
      const { signal } = playing;
      void play(bytes.slice(0), draw, signal).catch(() => undefined);
    },
    hide: (canvas) => {
      const image = screens.get(canvas);
      if (!image) return;
      screens.delete(canvas);
      inView.unobserve(canvas);
      if (canvas.isConnected) {
        canvas.replaceWith(image);
        inView.observe(image);
      }
      if (screens.size > 0) return;
      playing?.abort();
      playing = null;
      now?.close();
      now = null;
    },
  };
  return film;
}

const inView = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    const film = ownerOf.get(target);
    if (target instanceof HTMLImageElement && isIntersecting) film?.show(target);
    if (target instanceof HTMLCanvasElement && !isIntersecting) film?.hide(target);
  }
});

function holdStill(image: HTMLImageElement): void {
  const frozen = image.src.startsWith('data:');
  if (!isPaused() && frozen) image.src = image.dataset['moves'] ?? image.src;
  if (!isPaused() || frozen) return;
  const { src } = image;
  void image.decode().then(() => {
    if (!isPaused() || image.src !== src) return;
    image.dataset['moves'] = src;
    image.src = canvasLike(image, image, { width: image.naturalWidth, height: image.naturalHeight }, 'all').toDataURL('image/webp');
  }).catch(() => undefined);
}

onPause(() => {
  for (const image of document.querySelectorAll<HTMLImageElement>('img[data-moves]')) holdStill(image);
  for (const video of document.querySelectorAll<HTMLVideoElement>('video[data-moves]')) {
    if (isPaused()) video.pause();
    else void video.play().catch(() => undefined);
  }
});

export const keepFilm = (src: string, bytes: ArrayBuffer): void => { if (!films.has(src) && lengthOf(bytes) > 0) films.set(src, filmOf(bytes)); };

export function pausable(image: HTMLImageElement, src: string): void {
  const film = films.get(src);
  if (!film) return;
  ownerOf.set(image, film);
  if (canFreeze()) {
    inView.observe(image);
    return;
  }
  image.dataset['moves'] = '';
  holdStill(image);
}

export const showNow = (image: HTMLImageElement): void => { if (canFreeze()) ownerOf.get(image)?.show(image); };
