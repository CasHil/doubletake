import { parseCriteria, parseStep } from '../format/criteria.ts';
import { parseVersions } from '../format/versions.ts';

interface Example {
  code: string;
  wrong: boolean;
}

export const examples = (markdown: string): Example[] =>
  [...markdown.matchAll(/^```md( wrong)?\n([\s\S]*?)^```/gm)].map((match) => ({ code: match[2] ?? '', wrong: match[1] !== undefined }));

export function complaints(code: string): string[] {
  const { criteria, problems } = parseVersions(code) ?? parseCriteria(code);
  return [...problems, ...criteria.flatMap((criterion) => criterion.error ?? [])];
}

const stepTable = (markdown: string): string => /^\| Step \|[\s\S]*?\n\n/m.exec(markdown)?.[0] ?? '';

export const stepsInTable = (markdown: string): string[] =>
  [...stepTable(markdown).matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1] ?? '');

export function verbOf(source: string): string {
  const step = parseStep(source);
  if ('error' in step) throw new Error(step.error);
  return step.verb;
}

export function knownVerbs(): string[] {
  const step = parseStep('list every step');
  if (!('error' in step)) throw new Error('Expected an unknown step.');
  return step.error.replace(/^.*Known: |\.$/g, '').split('; ').map(verbOf);
}
