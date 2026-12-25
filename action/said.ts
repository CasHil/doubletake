export interface Said {
  name: string | RegExp;
  exact: boolean;
}

const OTHER = String.raw`[^\p{L}\p{N}]`;

export function saidWays(text: string): Said[] {
  const plain = text.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`);
  const onlyThat = new RegExp(`^${OTHER}*${plain}${OTHER}*$`, 'iu');
  const thatFirst = new RegExp(`^${OTHER}*${plain}(${OTHER}|$)`, 'iu');
  const wholeWords = new RegExp(`(^|${OTHER})${plain}(${OTHER}|$)`, 'iu');
  return [{ name: text, exact: true }, ...[onlyThat, thatFirst, wholeWords].map((name) => ({ name, exact: false })), { name: text, exact: false }];
}
