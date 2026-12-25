const AT_ONCE = 3;
const FRAME = 0x414e4d46;
const FIRST_CHUNK = 12;
const HEADER = 8;
const DURATION = 12;

type Picture = HTMLImageElement | HTMLVideoElement;

interface Wanted {
  picture: Picture;
  start: () => Promise<void>;
}

let waiting: Wanted[] = [];
let busy = 0;
const lengths = new WeakMap<Element, Promise<number>>();

export function lengthOf(webp: ArrayBuffer): number {
  const view = new DataView(webp);
  let total = 0;
  for (let at = FIRST_CHUNK; at + HEADER + DURATION + 4 <= view.byteLength;) {
    const size = view.getUint32(at + 4, true);
    if (view.getUint32(at) === FRAME) total += view.getUint32(at + HEADER + DURATION, true) & 0xffffff;
    at += HEADER + size + (size % 2);
  }
  return total;
}

async function load(picture: Picture, src: string): Promise<number> {
  const response = await fetch(src).catch(() => null);
  const bytes = await response?.arrayBuffer().catch(() => null);
  picture.src = src;
  if (picture instanceof HTMLImageElement) await picture.decode().catch(() => undefined);
  return bytes && response?.headers.get('content-type') === 'image/webp' ? lengthOf(bytes) : 0;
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

export function loadInTurn(picture: Picture, src: string): void {
  const { promise, resolve } = Promise.withResolvers<number>();
  lengths.set(picture, promise);
  waiting.push({ picture, start: async () => resolve(await load(picture, src)) });
  queueMicrotask(next);
}

export function loadNow(node: Element | undefined): void {
  const inside = waiting.filter(({ picture }) => node?.contains(picture));
  waiting = waiting.filter((wanted) => !inside.includes(wanted));
  for (const { start } of inside) void start();
}

export async function longest(node: Element): Promise<number> {
  const found = await Promise.all([...node.querySelectorAll('img, video')].map(async (picture) => lengths.get(picture) ?? 0));
  return Math.max(0, ...found);
}
