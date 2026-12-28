import { alike, anySpelling } from './spellings.ts';

export interface Said {
  name: string | RegExp;
  exact: boolean;
  whole: RegExp | null;
}

const OTHER = String.raw`[^\p{L}\p{N}]`;

export function saidWays(text: string): Said[] {
  const plain = anySpelling(text);
  const onlyThat = new RegExp(`^${OTHER}*${plain}${OTHER}*$`, 'iu');
  const wholeWords = new RegExp(`(^|${OTHER})${plain}(${OTHER}|$)`, 'iu');
  return [
    { name: text, exact: true, whole: onlyThat },
    { name: onlyThat, exact: false, whole: onlyThat },
    { name: wholeWords, exact: false, whole: null },
    { name: alike(text), exact: false, whole: null },
  ];
}
