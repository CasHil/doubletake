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

// What GitHub hides: a comment that starts a line runs to the first "-->", one inside a line must close
// before the next "<!--", and a comment inside backticks is only text.
const CODE_OR_COMMENT = /(`[^`\n]*`)|^ {0,3}<!--[\s\S]*?-->|<!--(?:(?!<!--)[\s\S])*?-->/m;

export const withoutHiddenComments = (text: string): string => text.split(CODE_OR_COMMENT).join('');

const LIST_ITEM = /^(?: {0,3}(?:[-*+]|\d+[.)]) +)+/;
const CHECKBOX = /^\[[ x]\] +/i;
const FENCE = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;

interface Block {
  mark: string;
  indent: number;
  lines: string[];
}

const textOf = (block: Block | null): string => block?.lines.join('\n') ?? '';
const isOutside = (indent: number, line: string): boolean => line.trim() !== '' && line.search(/\S/) < indent;

const openAt = (block: Block | null, line: string): Block | null => (block && !isOutside(block.indent, line) ? block : null);

function listIndentAt(line: string, before: number): number {
  const marker = line.match(LIST_ITEM)?.[0];
  if (marker !== undefined) return marker.length;
  return isOutside(before, line) ? 0 : before;
}

function blockFrom(line: string, indent: number): Block | null {
  const mark = line.slice(indent).replace(CHECKBOX, '').match(FENCE)?.[1];
  return mark === undefined ? null : { mark, indent, lines: [line] };
}

function afterLine(block: Block, line: string): Block | null {
  block.lines.push(line);
  const mark = line.slice(block.indent).match(FENCE)?.[1] ?? '';
  return mark.startsWith(block.mark) && line.trim() === mark ? null : block;
}

export function withoutExamples(text: string): { kept: string; unclosed: string } {
  const kept: string[] = [];
  let block: Block | null = null;
  let indent = 0;
  for (const line of text.split('\n')) {
    const open = openAt(block, line);
    if (!open) indent = listIndentAt(line, indent);
    block = open ? afterLine(open, line) : blockFrom(line, indent);
    if (!open && !block) kept.push(line);
  }
  return { kept: kept.join('\n'), unclosed: textOf(block) };
}
