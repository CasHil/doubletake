const CODE_OR_COMMENT = /(`[^`\n]*`)|<!--(?:(?!<!--)[\s\S])*?-->/;

export const withoutComments = (text: string): string => text.split(CODE_OR_COMMENT).join('');

const FENCE = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;

export function withoutExamples(text: string): { kept: string; unclosed: string } {
  const kept: string[] = [];
  let example: string[] = [];
  let fence = '';
  for (const line of text.split('\n')) {
    const mark = line.match(FENCE)?.[1] ?? '';
    const closes = fence !== '' && mark.startsWith(fence) && line.trim() === mark;
    if (fence === '' && mark === '') kept.push(line);
    else example.push(line);
    if (closes) [fence, example] = ['', []];
    else if (fence === '') fence = mark;
  }
  return { kept: kept.join('\n'), unclosed: example.join('\n') };
}
