import { z } from 'zod';
import { parseStep } from './criteria.ts';

export const FORMAT_VERSION = 6;
const WITHOUT_SPOTS = 2;
const WITHOUT_ENDS = 3;
const WITHOUT_BOTH = 4;
const WITHOUT_SPOT_CLIPS = 5;

const take = z.object({
  clip: z.string().nullable(),
  held: z.boolean().nullable(),
  error: z.string().nullable(),
});

const both = z.object({ sideBySide: z.string(), stacked: z.string() });

const verdict = z.enum(['pass', 'fail', 'unchecked']);

const pageOptions = z.object({
  phone: z.boolean().optional(),
  dark: z.boolean().optional(),
  kept: z.boolean().optional(),
  locale: z.string().optional(),
});

const comparison = z.object({
  look: z.enum(['same', 'different', 'unchecked']),
  reason: z.string().nullable(),
  before: z.string().nullable(),
  after: z.string().nullable(),
  spots: z.array(z.object({ before: z.string(), after: z.string(), clip: z.string().optional() })).default([]),
  moreSpots: z.number().default(0),
});

const pageResult = comparison.extend({
  words: z.array(z.object({ kind: z.enum(['added', 'removed', 'gap']), text: z.string() })).default([]),
  path: z.string(),
  options: pageOptions,
});

const criterionResult = z.object({
  n: z.number().int().positive(),
  title: z.string(),
  path: z.string().nullable(),
  options: pageOptions,
  steps: z.array(z.string()),
  before: take.nullable(),
  after: take.nullable(),
  both: both.nullable().default(null),
  end: comparison.nullable().default(null),
  verdict,
  reason: z.string().nullable(),
});

export const results = z.object({
  version: z.union([z.literal(WITHOUT_SPOTS), z.literal(WITHOUT_ENDS), z.literal(WITHOUT_BOTH), z.literal(WITHOUT_SPOT_CLIPS), z.literal(FORMAT_VERSION)]),
  sha: z.string(),
  baseSha: z.string().nullable(),
  preview: z.string().nullable(),
  problems: z.array(z.string()),
  none: z.string().nullable(),
  criteria: z.array(criterionResult),
  pages: z.array(pageResult),
});

export type Both = z.infer<typeof both>;
export type Take = z.infer<typeof take>;
export type Comparison = z.infer<typeof comparison>;
export type Verdict = z.infer<typeof verdict>;
export type Results = z.infer<typeof results>;

export interface Judgement {
  verdict: Verdict;
  reason: string | null;
}

const ALREADY_HOLDS =
  "Already holds on the base branch, so it doesn't show this change. Write the criterion from what should be new. " +
  'If it guards behaviour that must keep working, add "kept" to its page options.';

const NOT_NOW = "Doesn't hold on this branch.";

const failed = (before: Take | null, reason: string): Judgement => ({ verdict: 'fail', reason: before?.held === true ? `Worked before this change, broken now: ${reason}` : reason });

const pass: Judgement = { verdict: 'pass', reason: null };
const unchecked = (played: Take | null, branch: string): Judgement => ({ verdict: 'unchecked', reason: played?.error ?? `Couldn't play it on ${branch}.` });

function judgeBefore(before: Take | null): Judgement {
  if (before?.held === true) return { verdict: 'fail', reason: ALREADY_HOLDS };
  return before?.held === false ? pass : unchecked(before, 'the base branch');
}

export function judge(before: Take | null, after: Take | null, kept: boolean): Judgement {
  if (after?.held === false) return failed(before, after.error ?? NOT_NOW);
  if (after?.held !== true) return unchecked(after, 'this branch');
  return kept ? pass : judgeBefore(before);
}

export const inPart = ({ look, reason }: Pick<Comparison, 'look' | 'reason'>): boolean => look !== 'unchecked' && reason !== null;

export const contradicted = ({ none, pages }: Pick<Results, 'none' | 'pages'>): boolean => none !== null && pages.some(({ look }) => look === 'different');

export interface AlsoDifferent {
  pages: Results['pages'];
  criteria: Results['criteria'];
}

function withoutAnchor(path: string): string {
  return path.replace(/#(?![/!]).*$/, '');
}

function opened({ path, steps }: Results['criteria'][number]): string[] {
  const gone = steps.map((source) => parseStep(source)).flatMap((step) => ('error' in step || step.verb !== 'go to' ? [] : step.args));
  return [...(path === null ? [] : [path]), ...gone].map(withoutAnchor);
}

export function alsoDifferent({ criteria, pages }: Pick<Results, 'criteria' | 'pages'>): AlsoDifferent {
  const covered = new Set(criteria.filter(({ options }) => options.kept !== true).flatMap(opened));
  return {
    pages: pages.filter(({ look, path }) => look === 'different' && !covered.has(withoutAnchor(path))),
    criteria: criteria.filter((criterion) => criterion.end?.look === 'different' && !covered.has(opened(criterion).at(-1) ?? '')),
  };
}

export function overall({ problems, none, criteria, pages }: Pick<Results, 'problems' | 'none' | 'criteria' | 'pages'>): Verdict {
  if (problems.length > 0 || criteria.some((c) => c.verdict === 'fail')) return 'fail';
  if (none !== null) return pages.every((page) => page.look === 'same' && !inPart(page)) ? 'pass' : 'unchecked';
  if (criteria.length === 0) return 'fail';
  return criteria.every((c) => c.verdict === 'pass') ? 'pass' : 'unchecked';
}
