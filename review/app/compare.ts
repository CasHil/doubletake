import { button, el, icon } from './dom.ts';
import { clipInTurn, lasts, lengthOf, playedOnce } from './preload.ts';

type Side = 'before' | 'after';

interface Clip {
  clip: string;
  outcome: string;
}

interface Compared extends Record<Side, Clip> {
  title: string;
  phone: boolean;
}

interface Loaded {
  image: HTMLImageElement;
  bytes: ArrayBuffer;
}

const SWEEP_MS = 900;
const REST_MS = 900;
const LABEL = { before: 'Before', after: 'After' };
const SIGN = { before: '−', after: '+' };

const eased = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const wait = async (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });

async function restart({ image, bytes }: Loaded): Promise<void> {
  const last = image.src;
  image.src = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
  await image.decode().catch(() => undefined);
  if (last) URL.revokeObjectURL(last);
}

async function loaded(image: HTMLImageElement, src: string): Promise<Loaded | null> {
  const bytes = await clipInTurn(image, src);
  if (!bytes) return null;
  const clip = { image, bytes: playedOnce(bytes) };
  await restart(clip);
  return image.naturalWidth > 0 ? clip : null;
}

const shapeOf = ({ image }: Loaded): number => image.naturalWidth / image.naturalHeight;
const lengthTogether = (before: Loaded, after: Loaded): number => lengthOf(before.bytes) + SWEEP_MS + lengthOf(after.bytes) + REST_MS;

function player(node: HTMLElement, line: HTMLInputElement, clips: Record<Side, Promise<Loaded | null>>): (from: Side) => Promise<void> {
  let turn = 0;
  const show = (at: number): void => {
    line.value = String(at);
    node.style.setProperty('--at', `${at}%`);
    node.dataset['side'] = at > 50 ? 'before' : 'after';
  };
  const sweep = (mine: number, since: number): void => void requestAnimationFrame((now) => {
    if (mine !== turn) return;
    const done = Math.min(1, Math.max(0, now - since) / SWEEP_MS);
    show(100 - 100 * eased(done));
    if (done < 1) sweep(mine, since);
  });
  line.addEventListener('input', () => {
    turn += 1;
    show(line.valueAsNumber);
  });
  show(100);
  return async (from) => {
    turn += 1;
    const mine = turn;
    const [before, after] = await Promise.all([clips.before, clips.after]);
    if (!before || !after) return;
    if (from === 'before') {
      await restart(before);
      if (mine !== turn) return;
      show(100);
      await wait(lengthOf(before.bytes));
    }
    if (mine !== turn) return;
    await restart(after);
    if (mine === turn) sweep(mine, performance.now());
  };
}

export function compareNode({ title, phone, before, after }: Compared, enlarge: (side: Side, from: HTMLElement) => void): HTMLElement {
  const picture = (side: Side): HTMLImageElement => el('img', { className: side, alt: `${LABEL[side]}: ${title}`, draggable: false });
  const pictures = { before: picture('before'), after: picture('after') };
  const line = el('input', { type: 'range', min: '0', max: '100', step: 'any', ariaLabel: 'Drag between before and after' });
  line.addEventListener('pointerdown', (event) => event.stopPropagation());
  const stage = el('div', { className: 'stage' }, [pictures.after, pictures.before, el('i'), line]);
  const node = el('div', { className: `compare${phone ? ' phone' : ''}` });
  const clips = { before: loaded(pictures.before, before.clip), after: loaded(pictures.after, after.clip) };
  const play = player(node, line, clips);
  const name = (side: Side, { outcome }: Clip): HTMLElement => {
    const choice = button(`side ${side}`, [el('span', { className: 'sign', ariaHidden: 'true', textContent: SIGN[side] }), el('b', { textContent: LABEL[side] }), el('span', { textContent: outcome })], () => void play(side));
    choice.title = `Play ${side} again`;
    return choice;
  };
  const larger = button('enlarge', [icon('enlarge')], () => enlarge(node.dataset['side'] === 'before' ? 'before' : 'after', stage));
  larger.ariaLabel = 'Show the picture on the whole screen';
  node.append(el('div', { className: 'sides' }, [name('before', before), larger, name('after', after)]), stage);
  const both = Promise.all([clips.before, clips.after]);
  lasts(stage, both.then(([first, second]) => (first && second ? lengthTogether(first, second) : 0)));
  void both.then(([first, second]) => {
    if (first && second) stage.style.setProperty('--shape', String(Math.min(shapeOf(first), shapeOf(second))));
    else stage.replaceWith(el('p', { className: 'frame empty-frame', textContent: "The clips didn't load" }));
  });
  new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) void play('before'); }).observe(stage);
  return node;
}
