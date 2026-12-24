import type { Card, TextFile } from '../shared/card.ts';
import { marked, type MarkedLine } from '../shared/words.ts';
import { button, el, icon } from './dom.ts';

const SIGN = { added: '+', removed: '−', same: '', gap: '' };
const SPOKEN = { added: 'Added: ', removed: 'Removed: ', same: '', gap: '' };

function lineNode({ kind, pieces }: MarkedLine): HTMLElement {
  if (kind === 'gap') return el('p', { className: 'gap', ariaHidden: 'true' }, ['⋯']);
  return el('p', { className: kind }, [
    el('span', { className: 'sign', ariaHidden: 'true', textContent: SIGN[kind] }),
    el('span', { className: 'words' }, [
      SPOKEN[kind] ? el('span', { className: 'spoken', textContent: SPOKEN[kind] }) : null,
      ...pieces.map(({ text, changed }) => (changed ? el('mark', { textContent: text }) : text)),
    ]),
  ]);
}

export const linesNode = (lines: TextFile['lines']): HTMLElement => el('div', { className: 'lines' }, marked(lines).map(lineNode));

function fileNode({ path, from, removed, lines }: TextFile, sendBack: (about: string) => void): HTMLElement {
  const comment = button('comment', [icon('comment')], () => sendBack(path));
  comment.ariaLabel = `Send back about: ${path}`;
  const note = removed ? 'Deleted' : from ? `Was ${from}` : null;
  return el('article', { className: 'criterion text' }, [
    el('header', {}, [el('h3', {}, [el('code', { textContent: path })]), note ? el('span', { className: 'label', textContent: note }) : null, comment]),
    linesNode(lines),
  ]);
}

export function textNodes({ proof }: Card, sendBack: (about: string) => void): HTMLElement[] {
  const count = proof.text.length === 1 ? '1 file' : `${proof.text.length} files`;
  return [el('header', { className: 'bar' }, [el('h2', { textContent: 'Changed text' }), el('span', { textContent: count })]), ...proof.text.map((file) => fileNode(file, sendBack))];
}
