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
