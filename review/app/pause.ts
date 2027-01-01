import { button, el, icon } from './dom.ts';

const CHANGED = 'doubletake-pause';

export const isPaused = (): boolean => document.documentElement.hasAttribute('data-paused');

export const onPause = (run: () => void, options: AddEventListenerOptions = {}): void => document.addEventListener(CHANGED, run, options);

function toggle(): void {
  document.documentElement.toggleAttribute('data-paused');
  document.dispatchEvent(new Event(CHANGED));
}

export function pauseButton(): HTMLButtonElement {
  return button('pause', [
    el('span', { className: 'moving' }, [icon('pause'), el('span', { className: 'word', textContent: 'Pause' })]),
    el('span', { className: 'paused' }, [icon('play'), el('span', { className: 'word', textContent: 'Play' })]),
  ], toggle);
}
