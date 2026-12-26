const insideCode = (text: string, at: number): boolean => {
  const line = text.slice(text.lastIndexOf('\n', at - 1) + 1, at);
  return (line.match(/`/g) ?? []).length % 2 === 1;
};

export function withoutComments(text: string): string {
  const kept: string[] = [];
  let from = 0;
  let search = 0;
  for (;;) {
    const start = text.indexOf('<!--', search);
    if (start === -1) break;
    if (insideCode(text, start)) {
      search = start + 4;
      continue;
    }
    const end = text.indexOf('-->', start + 4);
    if (end === -1) break;
    kept.push(text.slice(from, start));
    from = end + 3;
    search = from;
  }
  return kept.join('') + text.slice(from);
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

export function withoutExamples(text: string): { text: string; open: boolean } {
  const kept: string[] = [];
  let fence = '';
  for (const line of text.split('\n')) {
    const found = line.match(FENCE);
    const mark = found?.[1] ?? '';
    const opens = mark !== '' && !(mark.startsWith('`') && (found?.[2] ?? '').includes('`'));
    if (fence === '' && !opens) kept.push(line);
    else if (fence === '') fence = mark;
    else if (mark.startsWith(fence) && line.trim() === mark) fence = '';
  }
  return { text: kept.join('\n'), open: fence !== '' };
}
