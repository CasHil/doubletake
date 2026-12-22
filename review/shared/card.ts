import { z } from 'zod/mini';

z.config({ jitless: true });

const text = z.nullable(z.string());
const verdict = z.enum(['pass', 'fail', 'unchecked']);
const state = z.enum(['ready', 'waiting', 'blocked']);
const fact = z.object({ kind: z.enum(['good', 'care', 'unknown']), text: z.string() });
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

const page = z.object({
  path: z.string(),
  options: z.array(z.string()),
  phone: z.boolean(),
  look: z.enum(['same', 'different', 'unchecked']),
  reason: text,
  before: text,
  after: text,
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
  proof: z.object({ kind: z.enum(['results', 'pending', 'none', 'broken']), verdict: z.nullable(verdict), note: text, problems: z.array(z.string()), criteria: z.array(criterion), pages: z.array(page) }),
  approved: z.boolean(),
  sentBack: z.boolean(),
});

export type Card = z.infer<typeof card>;
export type Verdict = z.infer<typeof verdict>;
export type Fact = z.infer<typeof fact>;
export type State = z.infer<typeof state>;
export type PageCard = z.infer<typeof page>;
export type CriterionCard = z.infer<typeof criterion>;

const target = z.object({ repo: z.string(), number: z.number() });

export const listing = z.object({ build: z.string(), sendBack: z.enum(['comment', 'dispatch']), prs: z.array(target) });

export type Listing = z.infer<typeof listing>;
