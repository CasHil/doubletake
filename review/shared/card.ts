import { z } from 'zod/mini';

z.config({ jitless: true });

const text = z.nullable(z.string());
const verdict = z.enum(['pass', 'fail', 'unchecked']);
const state = z.enum(['ready', 'waiting', 'blocked']);
const fact = z.object({ kind: z.enum(['good', 'care', 'unknown']), label: z.string(), detail: text });
const take = z.nullable(z.object({ clip: text, held: z.nullable(z.boolean()) }));

const criterion = z.object({
  n: z.number(),
  title: z.string(),
  options: z.array(z.string()),
  phone: z.boolean(),
  verdict,
  reason: text,
  before: take,
  after: take,
});

const line = z.object({ kind: z.enum(['added', 'removed', 'same', 'gap']), text: z.string() });

const page = z.object({
  path: z.string(),
  options: z.array(z.string()),
  phone: z.boolean(),
  look: z.enum(['same', 'different', 'unchecked']),
  reason: text,
  before: text,
  after: text,
  spots: z.array(z.object({ before: text, after: text })),
  moreSpots: z.number(),
  words: z.array(line),
});

const textFile = z.object({
  path: z.string(),
  from: text,
  removed: z.boolean(),
  lines: z.array(line),
});

export const card = z.object({
  repo: z.string(),
  number: z.number(),
  title: z.string(),
  sha: z.string(),
  url: z.string(),
  preview: text,
  head: z.string(),
  base: z.string(),
  onto: text,
  into: text,
  summary: z.string(),
  notice: text,
  state,
  why: z.string(),
  size: z.object({ added: z.number(), removed: z.number(), files: z.number() }),
  facts: z.array(fact),
  proof: z.object({ kind: z.enum(['results', 'pending', 'none', 'broken', 'text', 'checks']), verdict: z.nullable(verdict), note: text, problems: z.array(z.string()), criteria: z.array(criterion), pages: z.array(page), text: z.array(textFile), asksAboutText: z.boolean() }),
  approved: z.boolean(),
  sentBack: z.boolean(),
  sendBack: z.enum(['comment', 'dispatch']),
});

export type Card = z.infer<typeof card>;
export type Verdict = z.infer<typeof verdict>;
export type Fact = z.infer<typeof fact>;
export type State = z.infer<typeof state>;
export type TextFile = z.infer<typeof textFile>;
export type PageCard = z.infer<typeof page>;
export type CriterionCard = z.infer<typeof criterion>;

const showsNew = ({ options }: CriterionCard): boolean => !options.includes('kept');

function byLook({ criteria, pages }: Card['proof']): string | null {
  if (criteria.some(showsNew) || pages.some(({ look }) => look === 'different')) return null;
  if (criteria.length + pages.length === 0) return 'Only its description says that nothing visible changes';
  return 'Nothing to compare, old and new look the same';
}

function nothingToCompare(proof: Card['proof']): string | null {
  if (proof.kind === 'none') return 'No proof of what this changes';
  if (proof.kind === 'checks') return 'Nothing to compare, its proof is a check that passed';
  if (proof.kind === 'results') return byLook(proof);
  return proof.asksAboutText ? null : 'It only changes text that your settings leave out';
}

export function heldBack({ sentBack, state: now, why, onto, proof }: Card): string | null {
  if (sentBack) return 'You sent this back, and nothing changed since';
  if (now !== 'ready') return why;
  return onto ? `Waits for the pull request below it, ${onto}` : nothingToCompare(proof);
}

const target = z.object({ repo: z.string(), number: z.number() });

export const listing = z.object({ build: z.string(), prs: z.array(target) });

export type Listing = z.infer<typeof listing>;
