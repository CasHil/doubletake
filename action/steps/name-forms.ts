import { inAnySpelling, spellingPattern } from './spellings.ts';

export interface NameForm {
  name: string | RegExp;
  exact: boolean;
  whole: RegExp | null;
}

const OTHER = String.raw`[^\p{L}\p{N}]`;

export function nameForms(text: string): NameForm[] {
  const plain = spellingPattern(text);
  const onlyThat = new RegExp(`^${OTHER}*${plain}${OTHER}*$`, 'iu');
  const wholeWords = new RegExp(`(^|${OTHER})${plain}(${OTHER}|$)`, 'iu');
  return [
    { name: text, exact: true, whole: onlyThat },
    { name: onlyThat, exact: false, whole: onlyThat },
    { name: wholeWords, exact: false, whole: null },
    { name: inAnySpelling(text), exact: false, whole: null },
  ];
}
