const CODE_OR_COMMENT = /(`[^`\n]*`)|<!--(?:(?!\n[ \t]*(?:[\n#]|(?:[-*+]|\d+[.)])[ \t]|<!--|`{3}|~{3}))[\s\S])*?-->/;
const LIST_ITEM = /^(?: {0,3}(?:[-*+]|\d+[.)]) +)+/;
const CHECKBOX = /^\[[ x]\] +/i;
const FENCE = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;
const COMMENT = /^ {0,3}(<!--)(?!.*-->)/;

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
  const inside = line.slice(indent).replace(CHECKBOX, '');
  const mark = (inside.match(FENCE) ?? inside.match(COMMENT))?.[1];
  return mark === undefined ? null : { mark, indent, lines: [line] };
}

function closes({ mark, indent }: Block, line: string): boolean {
  if (mark === '<!--') return line.includes('-->');
  const end = line.slice(indent).match(FENCE)?.[1] ?? '';
  return end.startsWith(mark) && line.trim() === end;
}

function afterLine(block: Block, line: string): Block | null {
  block.lines.push(line);
  return closes(block, line) ? null : block;
}

export function shownIn(text: string): { kept: string; unclosed: string } {
  const kept: string[] = [];
  let block: Block | null = null;
  let indent = 0;
  for (const line of text.split('\n')) {
    const open = openAt(block, line);
    if (!open) indent = listIndentAt(line, indent);
    block = open ? afterLine(open, line) : blockFrom(line, indent);
    if (!open && !block) kept.push(line);
  }
  return { kept: kept.join('\n').split(CODE_OR_COMMENT).join(''), unclosed: textOf(block) };
}
