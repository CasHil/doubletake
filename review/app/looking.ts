import { clamp, drawCrowd, mix, smooth } from './crowd.ts';
import { calm, el } from './dom.ts';

const GROW_MS = 700;
const LEAVE_MS = 450;
const SHARPEST = 2.5;

interface Spot {
  x: number;
  y: number;
}

let leave: ((to: Element | null) => void) | null = null;

function middleOf(node: Element, feed: HTMLElement): Spot {
  const [box, around] = [node.getBoundingClientRect(), feed.getBoundingClientRect()];
  return { x: box.x + box.width / 2 - around.x, y: box.y + box.height / 2 - around.y };
}

function fit(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): { width: number; height: number } {
  const { clientWidth: width, clientHeight: height } = canvas;
  const sharp = Math.min(devicePixelRatio, SHARPEST);
  if (canvas.width !== Math.round(width * sharp)) canvas.width = Math.round(width * sharp);
  if (canvas.height !== Math.round(height * sharp)) canvas.height = Math.round(height * sharp);
  ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { width, height };
}

function start(feed: HTMLElement, from: Spot): (to: Element | null) => void {
  const canvas = el('canvas', { className: 'crowd', ariaHidden: 'true' });
  const ctx = canvas.getContext('2d');
  const began = performance.now();
  let left: { at: number; to: Spot | null } | null = null;
  const end = (): void => {
    canvas.remove();
    if (!document.querySelector('.crowd')) document.body.classList.remove('looking');
  };
  const frame = (now: number): void => {
    const gone = left ? clamp((now - left.at) / LEAVE_MS) : 0;
    if (!ctx || gone === 1) {
      end();
      return;
    }
    const { width, height } = fit(canvas, ctx);
    const grown = clamp((now - began) / GROW_MS);
    const middle = { x: mix(from.x, width / 2, smooth(grown)), y: mix(from.y, height * 0.4, smooth(grown)) };
    const { x, y } = left?.to ?? middle;
    drawCrowd({ ctx, width, height, x: mix(middle.x, x, smooth(gone)), y: mix(middle.y, y, smooth(gone)), seconds: Math.max(0, now - began) / 1000, grown: grown * (left?.to ? 1 - gone : 1) });
    requestAnimationFrame(frame);
  };
  document.body.classList.add('looking');
  feed.before(canvas);
  requestAnimationFrame(frame);
  return (to) => {
    left = { at: performance.now(), to: to && middleOf(to, feed) };
    canvas.classList.toggle('away', !to);
  };
}

export function lookAround(feed: HTMLElement): void {
  const eyes = feed.querySelector('.message:first-child:has(.loading) > .eyes');
  if (eyes && !leave && !calm()) leave = start(feed, middleOf(eyes, feed));
  if (eyes || !leave) return;
  leave(feed.querySelector('.finished > .eyes'));
  leave = null;
}
