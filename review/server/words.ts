import type { TextFile } from '../shared/card.ts';
import type { ChangedFile, Changes } from './facts.ts';

const PROSE = /\.(md|markdown|rst|adoc)$/i;
const MOST_LINES = 1000;
const HIDDEN = /[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

type Line = TextFile['lines'][number];

const KINDS: Record<string, Line['kind']> = { '+': 'added', '-': 'removed', ' ': 'same', '@': 'gap' };

export const withHiddenShown = (text: string): string => text.replace(HIDDEN, '\ufffd');

function lineOf(raw: string): Line[] {
  const kind = KINDS[raw.slice(0, 1)];
  return kind ? [{ kind, text: kind === 'gap' ? '' : withHiddenShown(raw.slice(1)) }] : [];
}

function readFile({ filename, previous_filename: before, status, patch = '', changes }: ChangedFile): TextFile | null {
  const lines = patch.split('\n').flatMap(lineOf);
  const readable = lines.length > 0 || status === 'renamed';
  const complete = readable && lines.filter(({ kind }) => kind === 'added' || kind === 'removed').length === changes;
  const names = [filename, before ?? filename];
  return complete && names.every((name) => PROSE.test(name)) ? { path: filename, from: before ?? null, removed: status === 'removed', lines } : null;
}

export function changedText({ files }: Changes, total: number): TextFile[] | null {
  if (!files || files.length === 0 || files.length < total) return null;
  if (files.reduce((sum, { changes }) => sum + changes, 0) > MOST_LINES) return null;
  const read = files.map(readFile).filter((file) => file !== null);
  return read.length === files.length ? read : null;
}
