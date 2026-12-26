import { button, el, icon } from './dom.ts';

const KEY = 'doubletake-stay';

const draw = (stays: boolean): void => { document.documentElement.toggleAttribute('data-stay', stays); };

draw(localStorage.getItem(KEY) === 'yes');

export function pauseButton(): HTMLButtonElement {
  return button('pause', [
    el('span', { className: 'moving' }, [icon('pause'), el('span', { className: 'spoken', textContent: 'Pause' })]),
    el('span', { className: 'paused' }, ['Paused', icon('play')]),
  ], () => {
    const stays = !document.documentElement.hasAttribute('data-stay');
    localStorage.setItem(KEY, stays ? 'yes' : 'no');
    draw(stays);
  });
}
