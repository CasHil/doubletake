import { z } from 'zod';

export const FORMAT_VERSION = 4;
const WITHOUT_APPS = 3;
const WITHOUT_SPOTS = 2;

const take = z.object({
  clip: z.string().nullable(),
  held: z.boolean().nullable(),
  error: z.string().nullable(),
});

const verdict = z.enum(['pass', 'fail', 'unchecked']);

const pageOptions = z.object({
  phone: z.boolean().optional(),
  dark: z.boolean().optional(),
  kept: z.boolean().optional(),
  locale: z.string().optional(),
  app: z.string().optional(),
});

const pageResult = z.object({
  spots: z.array(z.object({ before: z.string(), after: z.string() })).default([]),
  moreSpots: z.number().default(0),
  words: z.array(z.object({ kind: z.enum(['added', 'removed', 'gap']), text: z.string() })).default([]),
  path: z.string(),
  options: pageOptions,
  look: z.enum(['same', 'different', 'unchecked']),
  reason: z.string().nullable(),
  before: z.string().nullable(),
  after: z.string().nullable(),
});

const criterionResult = z.object({
  n: z.number().int().positive(),
  title: z.string(),
  path: z.string().nullable(),
  options: pageOptions,
  steps: z.array(z.string()),
  before: take.nullable(),
  after: take.nullable(),
  verdict,
  reason: z.string().nullable(),
});

export const results = z.object({
  version: z.union([z.literal(WITHOUT_SPOTS), z.literal(WITHOUT_APPS), z.literal(FORMAT_VERSION)]),
  sha: z.string(),
  baseSha: z.string().nullable(),
  preview: z.string().nullable(),
  problems: z.array(z.string()),
  none: z.string().nullable(),
  criteria: z.array(criterionResult),
  pages: z.array(pageResult),
  app: z.object({ name: z.string(), all: z.array(z.string()), elsewhere: z.number() }).optional(),
});

export type Take = z.infer<typeof take>;
export type Verdict = z.infer<typeof verdict>;
export type Results = z.infer<typeof results>;

export interface Judgement {
  verdict: Verdict;
  reason: string | null;
}

const ALREADY_HOLDS =
  "Already holds on the base branch, so it doesn't show this change. Write the criterion from what should be new. " +
  'If it guards behaviour that must keep working, add "kept" to its page options.';

const pass: Judgement = { verdict: 'pass', reason: null };
const unchecked = (played: Take | null, branch: string): Judgement => ({ verdict: 'unchecked', reason: played?.error ?? `Couldn't play it on ${branch}.` });

function judgeBefore(before: Take | null): Judgement {
  if (before?.held === true) return { verdict: 'fail', reason: ALREADY_HOLDS };
  return before?.held === false ? pass : unchecked(before, 'the base branch');
}

export function judge(before: Take | null, after: Take | null, kept: boolean): Judgement {
  if (after?.held === false) return { verdict: 'fail', reason: after.error ?? "Doesn't hold on this branch." };
  if (after?.held !== true) return unchecked(after, 'this branch');
  return kept ? pass : judgeBefore(before);
}

export const contradicted = ({ none, pages }: Pick<Results, 'none' | 'pages'>): boolean => none !== null && pages.some(({ look }) => look === 'different');

export function overall({ problems, none, criteria, pages, app }: Pick<Results, 'problems' | 'none' | 'criteria' | 'pages' | 'app'>): Verdict {
  if (problems.length > 0 || criteria.some((c) => c.verdict === 'fail')) return 'fail';
  if (none !== null) return pages.every(({ look }) => look === 'same') ? 'pass' : 'unchecked';
  if (criteria.length === 0) return app && app.elsewhere > 0 ? 'pass' : 'fail';
  return criteria.every((c) => c.verdict === 'pass') ? 'pass' : 'unchecked';
}
