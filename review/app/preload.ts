const AT_ONCE = 3;
const FRAME = 0x414e4d46;
const ANIMATION = 0x414e494d;
const TIMES = 4;
const FIRST_CHUNK = 12;
const HEADER = 8;
const DURATION = 12;

type Picture = HTMLImageElement | HTMLVideoElement;
type OnLoad = (bytes: ArrayBuffer) => void;

interface Wanted {
  picture: Element;
  start: () => Promise<void>;
}

let waiting: Wanted[] = [];
let busy = 0;
const lengths = new WeakMap<Element, Promise<number>>();

function* chunks(view: DataView, kind: number): Generator<number> {
  for (let at = FIRST_CHUNK; at + HEADER <= view.byteLength;) {
    const size = view.getUint32(at + 4, true);
    if (view.getUint32(at) === kind && at + HEADER + size <= view.byteLength) yield at + HEADER;
    at += HEADER + size + (size % 2);
  }
}

export const isVideo = (clip: string): boolean => /\.(webm|mp4)(\?|$)/.test(clip);
export const isAnimated = (clip: string): boolean => /\.webp(\?|$)/.test(clip);

export function lengthOf(webp: ArrayBuffer): number {
  const view = new DataView(webp);
  return [...chunks(view, FRAME)].reduce((total, at) => total + (view.getUint32(at + DURATION, true) & 0xffffff), 0);
}

export function playedOnce(webp: ArrayBuffer): ArrayBuffer {
  const once = webp.slice();
  const view = new DataView(once);
  for (const at of chunks(view, ANIMATION)) view.setUint16(at + TIMES, 1, true);
  return once;
}

async function clipAt(src: string): Promise<ArrayBuffer | null> {
  const response = await fetch(src).catch(() => null);
  return response?.headers.get('content-type') === 'image/webp' ? response.arrayBuffer().catch(() => null) : null;
}

async function load(picture: Picture, src: string, onLoad: OnLoad): Promise<number> {
  const bytes = await clipAt(src);
  picture.src = src;
  if (picture instanceof HTMLImageElement) await picture.decode().catch(() => undefined);
  if (bytes) onLoad(bytes);
  return bytes ? lengthOf(bytes) : 0;
}

function next(): void {
  while (busy < AT_ONCE) {
    const wanted = waiting.shift();
    if (!wanted) return;
    busy += 1;
    void wanted.start().finally(() => {
      busy -= 1;
      next();
    });
  }
}

export function loadInTurn(picture: Picture, src: string, onLoad: OnLoad): void {
  const { promise, resolve } = Promise.withResolvers<number>();
  lengths.set(picture, promise);
  waiting.push({ picture, start: async () => resolve(await load(picture, src, onLoad)) });
  queueMicrotask(next);
}

export async function clipInTurn(picture: Element, src: string): Promise<ArrayBuffer | null> {
  const { promise, resolve } = Promise.withResolvers<ArrayBuffer | null>();
  waiting.push({ picture, start: async () => resolve(await clipAt(src)) });
  queueMicrotask(next);
  return promise;
}

export const lasts = (node: Element, length: Promise<number>): void => void lengths.set(node, length);

export const lastsAsLongAs = (node: Element, other: Element): void => lasts(node, lengths.get(other) ?? Promise.resolve(0));

export function loadNow(node: Element | undefined): void {
  const inside = waiting.filter(({ picture }) => node?.contains(picture));
  waiting = waiting.filter((wanted) => !inside.includes(wanted));
  for (const { start } of inside) void start();
}

export async function longest(node: Element): Promise<number> {
  const found = await Promise.all([...node.querySelectorAll('img, canvas, video, .stage')].map(async (picture) => lengths.get(picture) ?? 0));
  return Math.max(0, ...found);
}
