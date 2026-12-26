import { fromMarkdown } from 'mdast-util-from-markdown';

type Node = ReturnType<typeof fromMarkdown> | ReturnType<typeof fromMarkdown>['children'][number];

interface Part {
  type: Node['type'];
  start: number;
  end: number;
}

const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const MARKERS = /(^|\n)(?:[-*+>]|\d+[.)]|[ \t])*$/;
const FENCE = /^(`{3,}|~{3,})/;

const partsIn = (node: Node): Part[] => [
  { type: node.type, start: node.position?.start.offset ?? 0, end: node.position?.end.offset ?? 0 },
  ...('children' in node ? node.children.flatMap(partsIn) : []),
];

function hiddenBy({ type, start, end }: Part, text: string): Part[] {
  const source = text.slice(start, end);
  if (type === 'code') return FENCE.test(source) ? [{ type, start, end }] : [];
  return type === 'html' ? [...source.matchAll(COMMENT)].map((found) => ({ type, start: start + found.index, end: start + found.index + found[0].length })) : [];
}

function isClosed({ type, start, end }: Part, text: string): boolean {
  const source = text.slice(start, end);
  if (type === 'html') return source.endsWith('-->');
  const last = source.split('\n').slice(1).at(-1)?.replace(/^[\s>]+/, '').trimEnd() ?? '';
  return last.startsWith(source.match(FENCE)?.[0] ?? '') && /^(`+|~+)$/.test(last);
}

export interface Shown {
  sections: string[];
  hidesRest: boolean;
}

export function sectionsShown(text: string, title: RegExp): Shown {
  const tree = fromMarkdown(text);
  const headings = tree.children.filter((node) => node.type === 'heading' && node.depth === 2).flatMap((node) => partsIn(node).slice(0, 1)).filter(({ start }) => text.startsWith('##', start));
  const hidden = partsIn(tree).flatMap((part) => hiddenBy(part, text));
  const unclosed = hidden.find((part) => part.end >= text.trimEnd().length && !isClosed(part, text));
  const sections = headings.flatMap(({ start, end }, i) => (title.test(text.slice(start, end)) ? [{ start: end, end: headings[i + 1]?.start ?? text.length }] : []));
  const shownBetween = (start: number, end: number): string => {
    const inside = hidden.filter((part) => part.start >= start && part.end <= end);
    return [{ end: start }, ...inside].map((part, i) => {
      const [between, next] = [text.slice(part.end, inside[i]?.start ?? end), inside[i]?.type];
      return next === 'code' ? between.replace(MARKERS, '$1') : between;
    }).join('');
  };
  return {
    sections: sections.map(({ start, end }) => shownBetween(start, end)),
    hidesRest: unclosed !== undefined && (sections.some(({ start, end }) => unclosed.start >= start && unclosed.start < end) || text.slice(unclosed.start).split('\n').some((line) => title.test(line))),
  };
}
