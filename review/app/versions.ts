import type { Card, VersionCard, VersionsCard } from '../shared/card.ts';
import { button, calm, el, icon, morph } from './dom.ts';
import { canvasLike, keepFilm, pausable, showNow } from './film.ts';
import { clipInTurn, loadNow } from './preload.ts';

export interface Picked {
  letter: string | null;
  remark: string;
}

const PERCENT = 100;
const EDGE = 2;

const part = (length: number, of: number): string => `${(length / of) * PERCENT}%`;

function crop(clip: VersionsCard, whole: NonNullable<VersionCard['place']>): HTMLElement {
  const place = { x: whole.x + EDGE, y: whole.y + EDGE, width: whole.width - 2 * EDGE, height: whole.height - 2 * EDGE };
  const image = el('img', { alt: '', draggable: false });
  Object.assign(image.style, { width: part(clip.width, place.width), left: part(-place.x, place.width), top: part(-place.y, place.height) });
  const node = el('div', { className: 'film' }, [image]);
  node.style.setProperty('--shape', String(place.width / place.height));
  return node;
}

const filmOf = (clip: VersionsCard, { place, error }: VersionCard): HTMLElement =>
  place ? crop(clip, place) : el('div', { className: 'film no-film', textContent: error ?? "Couldn't run" });

const nameOf = ({ letter, title }: VersionCard): string => (letter === null ? title : `${letter}: ${title}`);

const caption = ({ letter, title }: VersionCard): HTMLElement => el('span', { className: 'caption' }, [el('b', { textContent: letter ?? title }), letter === null ? null : el('span', { textContent: title })]);

function cellOf(version: VersionCard, film: HTMLElement, choose: () => void): HTMLElement {
  const cell = button('cell', [caption(version), film], choose);
  cell.ariaLabel = nameOf(version);
  cell.disabled = version.letter !== null && version.place === null;
  return cell;
}

const WORDS = {
  none: { title: 'Keep it as it is?', ask: 'What was missing?', send: 'Keep it' },
  one: (letter: string) => ({ title: `You picked ${letter}`, ask: 'Anything to change?', send: `Build ${letter}` }),
};

function choiceNode(version: VersionCard, film: HTMLElement, { back, send }: { back: () => void; send: (picked: Picked) => void }): HTMLElement {
  const { letter, held, error } = version;
  const { title, ask, send: label } = letter === null ? WORDS.none : WORDS.one(letter);
  const remark = el('textarea', { rows: 2, maxLength: 5000 });
  return el('div', { className: 'choice' }, [
    el('h1', { textContent: title }),
    el('div', { className: 'big' }, [film]),
    letter !== null && held !== true && error ? el('p', { className: 'flash fail' }, [icon('fail'), el('span', { textContent: error })]) : null,
    el('label', {}, [ask, remark]),
    el('div', { className: 'actions' }, [button('action', ['Back'], back), button('action primary', [label], () => send({ letter, remark: remark.value }))]),
  ]);
}

const images = (node: ParentNode): HTMLImageElement[] => [...node.querySelectorAll<HTMLImageElement>('img')];

export function versionsNode({ title, url, repo, number }: Card, clip: VersionsCard, send: (picked: Picked) => void): HTMLElement {
  const films = clip.all.map((version) => filmOf(clip, version));
  let src = clip.clip;
  const choose = (version: VersionCard, from: HTMLElement | undefined): void => {
    const film = filmOf(clip, version);
    void morph(from, () => {
      const shown = images(film);
      sheet.replaceChildren(choiceNode(version, film, { back: () => void morph(film, () => { sheet.replaceChildren(heading, cells); return from; }), send }));
      for (const image of shown) {
        image.src = src;
        pausable(image, clip.clip);
        showNow(image);
      }
      return film;
    });
  };
  const heading = el('header', {}, [
    el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', textContent: `${title} · ${repo} #${number}` }),
    el('h1', { textContent: 'Which one do you want?' }),
  ]);
  const cells = el('div', { className: 'cells' }, clip.all.map((version, i) => cellOf(version, films[i] ?? el('div'), () => choose(version, films[i]))));
  const sheet = el('div', { className: 'sheet versions' }, [heading, cells]);
  sheet.style.setProperty('--rows', String(Math.ceil(clip.all.length / 2)));
  sheet.style.setProperty('--count', String(clip.all.length));
  void clipInTurn(cells, clip.clip).then((bytes) => {
    if (bytes) keepFilm(clip.clip, bytes);
    if (bytes) src = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
    for (const image of images(cells)) {
      if (calm()) image.addEventListener('load', () => image.replaceWith(canvasLike(image, image, { width: image.naturalWidth, height: image.naturalHeight })), { once: true });
      image.src = src;
      if (!calm()) pausable(image, clip.clip);
    }
  });
  loadNow(cells);
  return sheet;
}
