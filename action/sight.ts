export const SIGHT = { axes: [['left', 'right', 'overflowX'], ['top', 'bottom', 'overflowY']], least: 1 } as const;

type Wanted = typeof SIGHT & { text: string };

export function firstInSight(elements: Element[], { text, axes, least }: Wanted): number {
  const placed = elements.map((el) => {
    const around: Element[] = [];
    let position = '';
    for (let at: Element | null = el; at && at !== document.body && position !== 'fixed'; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (position === 'absolute' && style.position === 'static' && style.transform === 'none') continue;
      around.push(at);
      ({ position } = style);
    }
    const inside = document.createRange();
    inside.selectNodeContents(el);
    return { el, around, box: (el instanceof HTMLInputElement ? el : inside).getBoundingClientRect() };
  });
  const reachable = placed.map(({ el, around, box }) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && axes.every(([start, end, overflow]) => {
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
    const [shown = '', wanted = ''] = [el.innerText, text].map((words) => words.replace(/\s+/g, '').toLowerCase());
    return shown.includes(wanted);
  });
}
