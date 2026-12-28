export const SAME_SIGNS = [['…', '...'], ['‘', "'"], ['’', "'"], ['“', '"'], ['”', '"']] as const;

const DOTS = String.raw`(?:\u2026|\.{3})`;
const SINGLE = String.raw`[\u0027\u2018\u2019]`;
const DOUBLE = String.raw`[\u0022\u201c\u201d]`;
const SPELLINGS = new Map([['...', DOTS], ['…', DOTS], ["'", SINGLE], ['‘', SINGLE], ['’', SINGLE], ['"', DOUBLE], ['“', DOUBLE], ['”', DOUBLE]]);

const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`).replaceAll('>', String.raw`\u003e`).replaceAll('`', String.raw`\u0060`);

export const spellingPattern = (text: string): string =>
  text.split(/(\.{3}|[…‘’'“”"])/).map((part) => SPELLINGS.get(part) ?? escaped(part)).join('').replace(/\s+/g, String.raw`\s+`);

const UNSEEN = String.raw`[\u00ad\u200b]*`;

const throughUnseen = (text: string): string =>
  text.split(/(\.{3}|\s+|)/u).filter(Boolean).map((part) => SPELLINGS.get(part) ?? (/^\s/.test(part) ? String.raw`[\s\u00ad\u200b]+` : escaped(part))).join(UNSEEN);

export function spellings(text: string): { short: RegExp; whole: RegExp } | null {
  if (!/\.{3}|[…‘’'“”"]/.test(text)) return null;
  return { short: new RegExp(spellingPattern(text), 'iu'), whole: new RegExp(throughUnseen(text), 'iu') };
}

export const inAnySpelling = (text: string): string | RegExp => spellings(text)?.whole ?? text;
