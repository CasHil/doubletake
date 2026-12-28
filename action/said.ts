import { alike, anySpelling } from './alike.ts';

export interface Said {
  name: string | RegExp;
  exact: boolean;
  whole: boolean;
}

const OTHER = String.raw`[^\p{L}\p{N}]`;

export function saidWays(text: string): Said[] {
  const plain = anySpelling(text);
  const onlyThat = new RegExp(`^${OTHER}*${plain}${OTHER}*$`, 'iu');
  const wholeWords = new RegExp(`(^|${OTHER})${plain}(${OTHER}|$)`, 'iu');
  return [
    { name: text, exact: true, whole: true },
    { name: onlyThat, exact: false, whole: true },
    { name: wholeWords, exact: false, whole: false },
    { name: alike(text), exact: false, whole: false },
  ];
}
