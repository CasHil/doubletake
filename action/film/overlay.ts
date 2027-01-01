import type { Page } from 'playwright';
import type { Spot } from './close-up.ts';

interface Overlay {
  root: ShadowRoot;
  raise: () => void;
  remove: () => void;
  show: (shown: boolean) => void;
  pass: (className: string, frames: Keyframe[], options: KeyframeAnimationOptions) => HTMLElement;
}

declare global {
  interface Window {
    doubletakeOverlay?: Overlay;
  }
}

const ARROW = 'M3 2v19.5l5-4.6 3.3 7.6 3.9-1.7-3.3-7.4h6.9z';
const STYLE = `
  :host::backdrop { display: none }
  .hand { position: absolute; left: 0; top: 0; opacity: 0; transition: opacity .25s }
  svg { display: block; width: 24px; height: 28px; fill: #0d1117; stroke: #fff; stroke-width: 2; stroke-linejoin: round; margin: -2px 0 0 -3px; transform-origin: 3px 2px; transition: transform .12s ease-out; filter: drop-shadow(0 2px 3px rgb(0 0 0 / .35)) }
  .down svg { transform: scale(.82) }
  .finger { width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%; background: rgb(13 17 23 / .3); border: 2px solid #fff; box-sizing: border-box; box-shadow: 0 2px 8px rgb(0 0 0 / .35); transition: transform .12s ease-out }
  .down .finger { transform: scale(.78) }
  .wave, .ring { position: absolute; box-sizing: border-box; border: 2.5px solid #2f81f7 }
  .wave { width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 50% }
  .row { position: absolute; box-sizing: border-box; border: 2px dashed #2f81f7; border-radius: 10px }
  .held { position: absolute; left: 0; top: 0; box-sizing: border-box; overflow: hidden; padding: 8px 12px; border: 2px dashed #2f81f7; border-radius: 10px; background: rgb(255 255 255 / .85); color: #0d1117; font: 14px/1.4 system-ui }
  .ring { border-color: #1f9d4d; border-radius: 10px; box-shadow: 0 0 0 5px rgb(31 157 77 / .2) }`;
const WITHOUT_RINGS = '.ring, .row { display: none }';

function install(style: string): boolean {
  if (window.doubletakeOverlay) {
    window.doubletakeOverlay.raise();
    return false;
  }
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;left:0;top:0;margin:0;border:0;padding:0;width:0;height:0;background:none;overflow:visible;pointer-events:none;z-index:2147483647';
  host.popover = 'manual';
  host.ariaHidden = 'true';
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(style);
  const root = host.attachShadow({ mode: 'closed' });
  root.adoptedStyleSheets = [sheet];
  document.documentElement.append(host);
  window.doubletakeOverlay = {
    root,
    raise: () => {
      host.hidePopover();
      host.showPopover();
    },
    remove: () => { host.remove(); },
    show: (shown) => { host.style.visibility = shown ? 'visible' : 'hidden'; },
    pass: (className, frames, options) => {
      const node = Object.assign(document.createElement('div'), { className });
      root.append(node);
      node.animate(frames, { fill: 'both', easing: 'cubic-bezier(.2,.7,.3,1)', ...options }).onfinish = () => { node.remove(); };
      return node;
    },
  };
  window.doubletakeOverlay.raise();
  return true;
}

function showHand(arrow: string): void {
  const hand = Object.assign(document.createElement('div'), { className: 'hand' });
  if (matchMedia('(pointer: coarse)').matches) hand.append(Object.assign(document.createElement('div'), { className: 'finger' }));
  else {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d', arrow);
    hand.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg')).append(line);
  }
  window.doubletakeOverlay?.root.append(hand);
  const follow = ({ clientX, clientY }: MouseEvent): void => {
    Object.assign(hand.style, { transform: `translate(${clientX}px, ${clientY}px)`, opacity: '1', transitionDelay: '0s' });
  };
  addEventListener('mousemove', follow, true);
  addEventListener('mousedown', ({ clientX, clientY }) => {
    hand.classList.add('down');
    const wave = window.doubletakeOverlay?.pass('wave', [{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1)', opacity: 0 }], { duration: 500 });
    if (wave) Object.assign(wave.style, { left: `${clientX}px`, top: `${clientY}px` });
  }, true);
  const letGo = (): void => {
    setTimeout(() => { hand.classList.remove('down'); }, 90);
    Object.assign(hand.style, { opacity: '0', transitionDelay: '.45s' });
  };
  addEventListener('mouseup', letGo, true);
  addEventListener('dragover', follow, true);
  for (const end of ['drop', 'dragend']) addEventListener(end, letGo, true);
}

function showHeld(): void {
  let held: { node: HTMLElement; left: number; top: number } | null = null;
  const letGo = (): void => {
    held?.node.remove();
    held = null;
  };
  addEventListener('dragstart', ({ target, clientX, clientY }) => {
    letGo();
    if (!(target instanceof HTMLElement)) return;
    const { x, y, width, height } = target.getBoundingClientRect();
    held = { node: Object.assign(document.createElement('div'), { className: 'held', textContent: target.innerText }), left: x - clientX, top: y - clientY };
    Object.assign(held.node.style, { width: `${width}px`, height: `${height}px` });
  }, true);
  addEventListener('dragover', ({ clientX, clientY }) => {
    if (!held) return;
    if (!held.node.isConnected) window.doubletakeOverlay?.root.prepend(held.node);
    held.node.style.transform = `translate(${clientX + held.left}px, ${clientY + held.top}px)`;
  }, true);
  for (const end of ['drop', 'dragend']) addEventListener(end, letGo, true);
}

export function ringAround(node: Element, kind: 'ring' | 'row' = 'ring'): Spot {
  const spot = (): Spot => {
    const box = node.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    const { x, y, width, height } = text.width > 0 && (kind === 'ring' ? text.width < box.width : box.width === 0) ? text : box;
    return { x, y, width, height };
  };
  const shown = { transform: 'scale(1)', opacity: 1 };
  const ring = window.doubletakeOverlay?.pass(kind, [{ transform: 'scale(1.12)', opacity: 0 }, { ...shown, offset: 0.2 }, { ...shown, offset: 0.85 }, { ...shown, opacity: 0 }], { duration: 1500 });
  const follow = (): void => {
    if (!ring?.isConnected) return;
    const { x, y, width, height } = spot();
    Object.assign(ring.style, { left: `${x - 7}px`, top: `${y - 7}px`, width: `${width + 14}px`, height: `${height + 14}px` });
    requestAnimationFrame(follow);
  };
  follow();
  return spot();
}

export async function showCursor(page: Page, { rings } = { rings: true }): Promise<void> {
  if (await page.evaluate(install, rings ? STYLE : `${STYLE}${WITHOUT_RINGS}`).catch(() => false)) await page.evaluate(showHand, ARROW).then(() => page.evaluate(showHeld)).catch(() => undefined);
}

export const hideCursor = (page: Page): Promise<void> => page.evaluate(() => window.doubletakeOverlay?.remove());

export async function withoutCursor<T>(page: Page, look: () => Promise<T>): Promise<T> {
  const show = (shown: boolean): Promise<void> => page.evaluate((on) => window.doubletakeOverlay?.show(on), shown);
  await show(false);
  return look().finally(() => show(true));
}
