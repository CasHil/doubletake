export function withoutComments(text: string): string {
  const kept: string[] = [];
  let rest = text;
  let start = rest.indexOf('<!--');
  let end = rest.indexOf('-->', start + 4);
  while (start !== -1 && end !== -1) {
    kept.push(rest.slice(0, start));
    rest = rest.slice(end + 3);
    start = rest.indexOf('<!--');
    end = rest.indexOf('-->', start + 4);
  }
  return kept.join('') + rest;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

export function withoutExamples(text: string): string {
  const kept: string[] = [];
  let fence = '';
  for (const line of text.split('\n')) {
    const mark = line.match(FENCE)?.[1] ?? '';
    if (fence === '' && mark === '') kept.push(line);
    else if (fence === '') fence = mark;
    else if (mark.startsWith(fence) && line.trim() === mark) fence = '';
  }
  return kept.join('\n');
}
