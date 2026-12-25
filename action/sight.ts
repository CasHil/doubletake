import { ALIKE } from './alike.ts';

export const SIGHT = { axes: [['left', 'right', 'overflowX'], ['top', 'bottom', 'overflowY']], least: 1, boxless: 'contents', alike: ALIKE } as const;

type Wanted = typeof SIGHT & { text: string };

export function firstInSight(elements: Element[], { text, axes, least, boxless, alike }: Wanted): number {
  const spelled = (words: string): string => alike.reduce((so, [one, other]) => so.replaceAll(one, other), words.replace(/\s+/g, '').toLowerCase());
  const boxesAround = (el: Element): Element[] => {
    const boxes: Element[] = [];
    for (let at: Element | null = el; at;) {
      if (getComputedStyle(at).display !== boxless) boxes.push(at);
      const root = at.getRootNode();
      at = at.assignedSlot ?? at.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
    }
    return boxes;
  };
  const appears = (el: Element): boolean => getComputedStyle(el).visibility === 'visible' && boxesAround(el)[0]?.checkVisibility({ opacityProperty: true }) === true;
  const placed = elements.map((el) => {
    const around: Element[] = [];
    let position = '';
    for (const at of boxesAround(el)) {
      if (at === document.body || position === 'fixed') break;
      const style = getComputedStyle(at);
      if (position === 'absolute' && style.position === 'static' && style.transform === 'none') continue;
      around.push(at);
      ({ position } = style);
    }
    const inside = document.createRange();
    inside.selectNodeContents(el);
    return { el, around, box: (el instanceof HTMLInputElement ? el : inside).getBoundingClientRect() };
  });
  const reachable = placed.map(({ el, around, box }) => appears(el) && axes.every(([start, end, overflow]) => {
    const left = around.reduce(({ from, to }, at) => {
      const [edge, how] = [at.getBoundingClientRect(), getComputedStyle(at)[overflow]];
      if (how === 'visible' || to - from <= least) return { from, to };
      if (how === 'auto' || how === 'scroll') return { from: edge[start], to: edge[end] };
      return { from: Math.max(from, edge[start]), to: Math.min(to, edge[end]) };
    }, { from: box[start], to: box[end] });
    return left.to - left.from > least;
  }));
  return elements.findIndex((el, i) => {
    if (!reachable[i] || !(el instanceof HTMLElement) || el instanceof HTMLInputElement || el.shadowRoot) return reachable[i];
    const [shown = '', wanted = ''] = [el.innerText, text].map(spelled);
    return shown.includes(wanted);
  });
}
