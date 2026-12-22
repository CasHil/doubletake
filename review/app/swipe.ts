import { buzz, find } from './dom.ts';

const COMMIT_PX = 110;
const DRAG_PX = 10;
const LEAVE_MS = 200;

export interface Swipes {
  right: { label: string; run: (() => void) | null };
  left: { label: string; run: () => void };
}

const sheetOf = (node: HTMLElement): HTMLElement => find(node, '.sheet', HTMLElement);

function rest(node: HTMLElement): void {
  node.classList.remove('dragging', 'armed');
  delete node.dataset['toward'];
  sheetOf(node).style.transform = '';
}

function follow(node: HTMLElement, dx: number, { right, left }: Swipes): void {
  const armed = Math.abs(dx) > COMMIT_PX;
  if (armed && !node.classList.contains('armed')) buzz(10);
  node.classList.add('dragging');
  node.classList.toggle('armed', armed);
  const towardRight = right.run ? 'right' : 'nowhere';
  node.dataset['toward'] = dx > 0 ? towardRight : 'left';
  find(node, '.stamp', HTMLElement).textContent = dx > 0 ? right.label : left.label;
  sheetOf(node).style.transform = `translateX(${dx}px)`;
}

export function swipeable(node: HTMLElement, swipes: Swipes): void {
  let start: { x: number; y: number } | null = null;
  let dragging = false;
  node.addEventListener('pointerdown', (event) => {
    if (event.isPrimary && event.pointerType !== 'mouse') start = { x: event.clientX, y: event.clientY };
    dragging = false;
  });
  node.addEventListener('pointermove', (event) => {
    if (!start || !event.isPrimary) return;
    const dx = event.clientX - start.x;
    if (!dragging && (Math.abs(dx) < DRAG_PX || Math.abs(dx) < Math.abs(event.clientY - start.y))) return;
    if (!dragging) node.setPointerCapture(event.pointerId);
    dragging = true;
    follow(node, dx, swipes);
  });
  node.addEventListener('pointerup', (event) => {
    const dx = start && dragging ? event.clientX - start.x : 0;
    start = null;
    rest(node);
    if (dx > COMMIT_PX) swipes.right.run?.();
    if (dx < -COMMIT_PX) swipes.left.run();
  });
  node.addEventListener('pointercancel', () => {
    start = null;
    rest(node);
  });
}

export function leave(node: HTMLElement, direction: 'left' | 'right', gone: () => void): () => void {
  node.dataset['leaving'] = direction;
  const timer = setTimeout(gone, LEAVE_MS);
  return () => {
    clearTimeout(timer);
    delete node.dataset['leaving'];
  };
}
