import { ALIKE } from './alike.ts';

export const SIGHT = { axes: [['left', 'right', 'overflowX'], ['top', 'bottom', 'overflowY']], least: 1, boxless: 'contents', alike: ALIKE, pseudos: ['::before', '::after'] } as const;

type Wanted = typeof SIGHT & { text: string; added: boolean };

export function firstInSight(elements: Element[], { text, added, axes, least, boxless, alike, pseudos }: Wanted): number {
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
  const styled = (el: Element): string[] => pseudos.map((pseudo) => {
    const { content, display, visibility, opacity } = getComputedStyle(el, pseudo);
    if (display === 'none' || visibility !== 'visible' || Number(opacity) === 0) return '';
    return [...content.matchAll(/(?<!\/ )"((?:[^"\\]|\\.)*)"/g)].map(([, words = '']) => words.replace(/\\(.)/g, '$1')).join('');
  });
  const wanted = spelled(text);
  const inPage = (el: Element): boolean => !(el instanceof HTMLElement) || el instanceof HTMLInputElement || el.shadowRoot !== null || spelled(el.innerText).includes(wanted);
  const inStylesheet = (el: Element): boolean => {
    const [before = '', after = ''] = styled(el);
    if (`${before}${after}`.trim() === '' || !(el instanceof HTMLElement)) return false;
    return !spelled(el.innerText).includes(wanted) && spelled(before + el.innerText + after).includes(wanted);
  };
  const placeOf = (el: Element): { around: Element[]; box: DOMRect } => {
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
    return { around, box: (el instanceof HTMLInputElement || added ? el : inside).getBoundingClientRect() };
  };
  const reachable = ({ around, box }: ReturnType<typeof placeOf>): boolean => axes.every(([start, end, overflow]) => {
    const left = around.reduce((shown, at) => {
      const [edge, how] = [at.getBoundingClientRect(), getComputedStyle(at)[overflow]];
      if (how === 'visible' || shown.to - shown.from <= least) return shown;
      if (how === 'auto' || how === 'scroll') return { from: edge[start], to: edge[end] };
      return { from: Math.max(shown.from, edge[start]), to: Math.min(shown.to, edge[end]) };
    }, { from: box[start], to: box[end] });
    return left.to - left.from > least;
  });
  const says = added ? inStylesheet : inPage;
  return elements.findIndex((el) => says(el) && appears(el) && reachable(placeOf(el)));
}
