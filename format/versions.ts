import { z } from 'zod';
import { ALLOW_MORE, hasCriteria, neverClosed, parseCriteria, type Criterion } from './criteria.ts';
import { sectionsShown } from './shown.ts';

export const VERSIONS_FILE = 'versions.json';
export const LETTERS = ['A', 'B', 'C'] as const;
const HEADING = /^##\s+Versions\s*$/;
const FEWEST = 2;

const place = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });

const played = z.object({ held: z.boolean().nullable(), error: z.string().nullable(), place: place.nullable() });

const version = played.extend({ letter: z.enum(LETTERS), title: z.string(), given: z.string(), steps: z.array(z.string()) });

export const versions = z.object({
  version: z.literal(1),
  sha: z.string(),
  baseSha: z.string().nullable(),
  preview: z.string().nullable(),
  problems: z.array(z.string()),
  phone: z.boolean(),
  clip: z.object({ file: z.string(), width: z.number(), height: z.number() }).nullable(),
  now: played,
  versions: z.array(version),
});

export type Place = z.infer<typeof place>;
export type Versions = z.infer<typeof versions>;

export function givenOf({ path, options: { locale, ...flags } }: Pick<Criterion, 'path' | 'options'>): string {
  const chosen = [...Object.entries(flags).filter(([, on]) => on).map(([name]) => name), ...(locale ? [locale] : [])];
  return `${path ?? ''}${chosen.length > 0 ? ` (${chosen.join(', ')})` : ''}`;
}

export interface AskedVersions {
  criteria: Criterion[];
  problems: string[];
}

const sameScreen = ([first, ...others]: Criterion[]): boolean => others.every(({ options }) => options.phone === first?.options.phone);

function problemsWith(criteria: Criterion[]): string[] {
  if (criteria.length < FEWEST || criteria.length > LETTERS.length) return [`The "## Versions" section has ${criteria.length} numbered versions. Give two or three to pick from.`];
  return sameScreen(criteria) ? [] : ['Some versions are for a phone and some are not. Film them all on the same screen.'];
}

const readVersions = (section: string): ReturnType<typeof parseCriteria> => parseCriteria(`## Criteria\n${section}\n${ALLOW_MORE}`);

const nextToCriteria = (sections: string[]): AskedVersions | null =>
  sections.some((section) => readVersions(section).criteria.some(({ path }) => path !== null))
    ? { criteria: [], problems: ['The description has both "## Criteria" and "## Versions". Keep "## Versions" to let someone pick one, or "## Criteria" once it is picked.'] }
    : null;

export function parseVersions(body: string): AskedVersions | null {
  const text = body.replace(/\r\n/g, '\n');
  const { sections, hidesRest } = sectionsShown(text, HEADING);
  if (hasCriteria(text)) return nextToCriteria(sections);
  const [section, second] = sections;
  if (hidesRest) return { criteria: [], problems: [neverClosed('versions')] };
  if (section === undefined) return null;
  if (second !== undefined) return { criteria: [], problems: ['The description has more than one "## Versions" section. Put all versions in one.'] };
  const { criteria, problems } = readVersions(section);
  return { criteria: criteria.slice(0, LETTERS.length), problems: [...(criteria.length > 0 ? problems : []), ...problemsWith(criteria)] };
}

export const criterionOf = ({ title, given, steps }: Pick<Versions['versions'][number], 'title' | 'given' | 'steps'>): string =>
  ['## Criteria', '', `1. ${title}`, `   Given ${given}`, ...steps.map((step) => `   - ${step}`)].join('\n');

export function withPicked(body: string, picked: Versions['versions'][number]): string | null {
  const [before, section, ...more] = body.replace(/\r\n/g, '\n').split(/^##[ \t]+Versions[ \t]*$/m);
  if (before === undefined || section === undefined || more.length > 0) return null;
  const rest = section.search(/^## /m);
  const described = `${before}${criterionOf(picked)}\n${rest === -1 ? '' : `\n${section.slice(rest)}`}`;
  const { criteria, problems } = parseCriteria(described);
  return parseVersions(described) === null && problems.length === 0 && criteria.length === 1 ? described : null;
}
