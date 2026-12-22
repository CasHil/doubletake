const SVG = 'http://www.w3.org/2000/svg';

const ICONS = {
  pass: 'M5 12.5l4.5 4.5L19 7.5',
  fail: 'M7 7l10 10M17 7L7 17',
  unchecked: 'M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.1-1.5 2.3M12 18.5v.01',
  waiting: 'M12 7.5V12l3 2M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18',
  back: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  previous: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  open: 'M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4',
};
export type IconName = keyof typeof ICONS;

type Child = Node | string | null;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, children: Child[] = []): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null));
  return node;
}

export function find<T extends Element>(root: ParentNode, selector: string, kind: abstract new () => T): T {
  const node = root.querySelector(selector);
  if (node instanceof kind) return node;
  throw new Error(`The page has no ${selector}.`);
}

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

export function button(className: string, children: Child[], onClick: () => void): HTMLButtonElement {
  const node = el('button', { type: 'button', className }, children);
  node.addEventListener('click', onClick);
  return node;
}

export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function buzz(ms: number): void {
  if ('vibrate' in navigator) navigator.vibrate(ms);
}
