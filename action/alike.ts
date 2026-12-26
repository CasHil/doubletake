export const ALIKE = [['…', '...'], ['‘', "'"], ['’', "'"], ['“', '"'], ['”', '"']] as const;

export const spelled = (words: string): string => ALIKE.reduce((so, [one, other]) => so.replaceAll(one, other), words.normalize('NFKD').replace(/[\s\p{Cf}\p{M}]+/gu, '').toUpperCase());

const DOTS = String.raw`(?:\u2026|\.{3})`;
const SINGLE = String.raw`[\u0027\u2018\u2019]`;
const DOUBLE = String.raw`[\u0022\u201c\u201d]`;
const SPELLINGS: Record<string, string> = { '...': DOTS, '…': DOTS, "'": SINGLE, '‘': SINGLE, '’': SINGLE, '"': DOUBLE, '“': DOUBLE, '”': DOUBLE };

const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`).replaceAll('>', String.raw`\u003e`);

export const anySpelling = (text: string): string =>
  text.split(/(\.{3}|[…‘’'“”"])/).map((part) => SPELLINGS[part] ?? escaped(part)).join('').replace(/\s+/g, String.raw`\s+`);

export const alike = (text: string): string | RegExp => (/\.{3}|[…‘’'“”"]/.test(text) ? new RegExp(anySpelling(text), 'iu') : text);
