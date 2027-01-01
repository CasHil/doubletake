import { z } from 'zod/mini';

z.config({ jitless: true });

const text = z.nullable(z.string());
const verdict = z.enum(['pass', 'fail', 'unchecked']);
const state = z.enum(['ready', 'waiting', 'blocked']);
const place = z.enum(['ready', 'checking', 'hidden']);
const fact = z.object({ kind: z.enum(['good', 'care', 'unknown']), label: z.string(), detail: text });
const take = z.nullable(z.object({ clip: text, held: z.nullable(z.boolean()) }));

const comparison = z.object({
  look: z.enum(['same', 'different', 'unchecked']),
  reason: text,
  before: text,
  after: text,
  spots: z.array(z.object({ before: text, after: text, clip: text })),
  moreSpots: z.number(),
});

const criterion = z.object({
  n: z.number(),
  title: z.string(),
  options: z.array(z.string()),
  phone: z.boolean(),
  verdict,
  reason: text,
  before: take,
  after: take,
  both: text,
  end: z.nullable(comparison),
});

const line = z.object({ kind: z.enum(['added', 'removed', 'same', 'gap']), text: z.string() });

const page = z.extend(comparison, {
  path: z.string(),
  options: z.array(z.string()),
  phone: z.boolean(),
  words: z.array(line),
  watchedIn: z.nullable(z.number()),
});

const textFile = z.object({
  path: z.string(),
  from: text,
  removed: z.boolean(),
  lines: z.array(line),
});

const film = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });

const version = z.object({ letter: text, title: z.string(), held: z.nullable(z.boolean()), error: text, place: z.nullable(film) });

const versions = z.object({ clip: z.string(), width: z.number(), height: z.number(), all: z.array(version) });

export const card = z.object({
  repo: z.string(),
  number: z.number(),
  title: z.string(),
  sha: z.string(),
  seen: z.string(),
  cameBack: z.boolean(),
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
  place,
  size: z.object({ added: z.number(), removed: z.number(), files: z.number() }),
  facts: z.array(fact),
  proof: z.object({ kind: z.enum(['results', 'pending', 'none', 'broken', 'text', 'checks', 'versions']), verdict: z.nullable(verdict), note: text, problems: z.array(z.string()), criteria: z.array(criterion), pages: z.array(page), text: z.array(textFile), versions: z.nullable(versions) }),
  approved: z.boolean(),
  sentBack: z.boolean(),
  sendBack: z.enum(['comment', 'dispatch']),
});

export type Card = z.infer<typeof card>;
export type Verdict = z.infer<typeof verdict>;
export type Fact = z.infer<typeof fact>;
export type State = z.infer<typeof state>;
export type Place = z.infer<typeof place>;
export type TextFile = z.infer<typeof textFile>;
export type Comparison = z.infer<typeof comparison>;
export type PageCard = z.infer<typeof page>;
export type VersionCard = z.infer<typeof version>;
export type VersionsCard = z.infer<typeof versions>;
export type CriterionCard = z.infer<typeof criterion>;

const target = z.object({ repo: z.string(), number: z.number() });

export const listing = z.object({ build: z.string(), prs: z.array(target) });

export type Listing = z.infer<typeof listing>;
