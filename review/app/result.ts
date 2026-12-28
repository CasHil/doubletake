import type { Card } from '../shared/card.ts';
import { el } from './dom.ts';
import { clipInTurn, playedOnce } from './preload.ts';

interface Result {
  src: string;
  title: string;
  phone: boolean;
  half: boolean;
}

function resultOf({ criteria, pages }: Card['proof']): Result | null {
  for (const { title, phone, after, both } of criteria) {
    const src = both ?? after?.clip;
    if (src) return { src, title, phone, half: both !== null };
  }
  for (const { path, phone, after } of pages) if (after) return { src: after, title: path, phone, half: false };
  return null;
}

async function lastPicture(data: ArrayBuffer, half: boolean): Promise<HTMLCanvasElement> {
  const decoder = new ImageDecoder({ data, type: 'image/webp' });
  await decoder.tracks.ready;
  const { image } = await decoder.decode({ frameIndex: Math.max(0, (decoder.tracks.selectedTrack?.frameCount ?? 1) - 1) });
  const canvas = el('canvas', { width: image.displayWidth, height: image.displayHeight / (half ? 2 : 1), role: 'img' });
  canvas.getContext('2d')?.drawImage(image, 0, half ? -canvas.height : 0);
  image.close();
  decoder.close();
  return canvas;
}

function lowerHalf(image: HTMLImageElement): HTMLElement {
  const node = el('div', { className: 'lower-half', role: 'img' }, [image]);
  node.style.setProperty('--shape', String((2 * image.naturalWidth) / image.naturalHeight));
  return node;
}

async function pictureAt({ src, half }: Result, place: HTMLElement): Promise<HTMLElement> {
  const animated = await clipInTurn(place, src);
  if (animated && 'ImageDecoder' in window) return lastPicture(animated, half);
  const image = el('img', { src: animated ? URL.createObjectURL(new Blob([playedOnce(animated)], { type: 'image/webp' })) : src, draggable: false });
  await image.decode();
  return half ? lowerHalf(image) : image;
}

export function resultNode({ proof }: Card): HTMLElement | null {
  const result = resultOf(proof);
  if (!result) return null;
  const node = el('div', { className: `result${result.phone ? ' phone' : ''}` });
  void pictureAt(result, node).then((picture) => {
    picture.ariaLabel = `After: ${result.title}`;
    node.append(picture);
  }).catch(() => node.remove());
  return node;
}
