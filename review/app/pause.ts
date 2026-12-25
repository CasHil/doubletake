import { button, find, icon } from './dom.ts';

const KEY = 'doubletake-stay';

const stays = (): boolean => localStorage.getItem(KEY) === 'yes';

export function showPause(): void {
  const node = button('pause', [], () => {
    localStorage.setItem(KEY, stays() ? 'no' : 'yes');
    draw();
  });
  const draw = (): void => {
    document.documentElement.toggleAttribute('data-stay', stays());
    node.replaceChildren(icon(stays() ? 'play' : 'pause'));
    node.ariaLabel = stays() ? 'Move on by itself' : 'Stay on each proof until you tap';
  };
  draw();
  find(document, '#bar', HTMLElement).append(node);
}
