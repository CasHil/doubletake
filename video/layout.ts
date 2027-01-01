import type { Size } from '../action/film/take.ts';

export type Place = Size & { x: number; y: number };

export const VIDEO: Size = { width: 1920, height: 1080 };
export const windowOf = (width: number): Size => ({ width, height: Math.round((width * VIDEO.height) / VIDEO.width) });
export const TITLE_HEIGHT = 120;
const MARGIN = 48;

export function placeOf(window: Size, { titles }: { titles: boolean }): Place {
  const top = titles ? TITLE_HEIGHT : MARGIN;
  const height = VIDEO.height - top - MARGIN;
  const width = 2 * Math.round((window.width * height) / window.height / 2);
  return { x: (VIDEO.width - width) / 2, y: top, width, height };
}
