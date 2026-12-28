export interface Spot {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ScrolledTo = Record<'top' | 'left', number>;

export interface Framing {
  spots: Spot[];
  scrolled: ScrolledTo[] | null;
  whole: boolean;
}

export const newFraming = (): Framing => ({ spots: [], scrolled: null, whole: false });

interface Size {
  width: number;
  height: number;
}

const CLOSE_UP = { width: 520, height: 400 };
const MARGIN = 40;

function along(starts: number[], ends: number[], { least, most }: { least: number; most: number }): { start: number; length: number } {
  const [from, to] = [Math.max(0, Math.min(...starts) - MARGIN), Math.min(most, Math.max(...ends) + MARGIN)];
  const length = 2 * Math.round(Math.min(most, Math.max(least, to - from)) / 2);
  return { start: Math.round(Math.max(0, Math.min(most - length, (from + to - length) / 2))), length };
}

export function closeUpOf(spots: Spot[], whole: Size): Spot {
  const isInside = ({ x, y, width, height }: Spot): boolean => x < whole.width && y < whole.height && x + width > 0 && y + height > 0;
  const inside = spots.filter(isInside);
  if (inside.length === 0 || spots.slice(-1).some((last) => !isInside(last)) || whole.width <= CLOSE_UP.width) return { x: 0, y: 0, ...whole };
  const across = along(inside.map(({ x }) => x), inside.map(({ x, width }) => x + width), { least: CLOSE_UP.width, most: whole.width });
  const down = along(inside.map(({ y }) => y), inside.map(({ y, height }) => y + height), { least: CLOSE_UP.height, most: whole.height });
  return { x: across.start, y: down.start, width: across.length, height: down.length };
}
