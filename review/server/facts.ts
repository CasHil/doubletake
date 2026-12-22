import { z } from 'zod';
import type { Fact } from '../shared/card.ts';
import type { Checks } from './checks.ts';
import type { GitHub } from './github.ts';
import type { Proof } from './proof.ts';
import type { Pull } from './pull.ts';

const PER_PAGE = 100;
const NAMED = 3;

const fileList = z.array(z.object({ filename: z.string(), status: z.string(), previous_filename: z.string().optional(), patch: z.string().optional(), sha: z.string().nullish().transform((sha) => sha ?? undefined) }));
export const comparison = z.object({ behind_by: z.number() });

export type ChangedFile = z.infer<typeof fileList>[number];

export interface Changes {
  files: ChangedFile[] | null;
  behind: number | null;
}

const SENSITIVE: [label: string, path: RegExp][] = [
  ['the database', /(^|\/)(migrations?|migrate|prisma|drizzle|alembic)\/|\.sql$/i],
  ['login or permissions', /(^|[/._-])(auth(n|z|enticat\w*|oriz\w*)?|login|session|permissions?|access|oauth|sso)([/._-]|$)/i],
  ['payments', /(^|[/._-])(payments?|billing|checkout|invoices?)([/._-]|$)/i],
  ['checks and deploys', /^\.github\/|(^|\/)(\.gitlab-ci\.yml|Jenkinsfile|Dockerfile[^/]*|docker-compose[^/]*|wrangler\.\w+)$|\.tf$/],
  ['dependencies', /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|uv\.lock|Gemfile(\.lock)?|go\.(mod|sum)|Cargo\.(toml|lock)|composer\.(json|lock))$/],
];
const DATABASE = SENSITIVE[0]?.[0];
const TEST = /(^|\/)(tests?|__tests__|specs?|e2e|cypress)\/|[._-](test|spec)\.\w+$|(^|\/)test_[^/]+\.py$/i;
const CODE = /\.(tsx?|jsx?|[cm][jt]s|vue|svelte|astro|css|scss|html|php|py|rb|go|rs|java|kt|cs|ex|exs|swift)$/i;

const good = (text: string): Fact => ({ kind: 'good', text });
const care = (text: string): Fact => ({ kind: 'care', text });
const unknown = (text: string): Fact => ({ kind: 'unknown', text });

const counted = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`;
const named = (files: ChangedFile[]): string => {
  const names = files.slice(0, NAMED).map(({ filename }) => filename).join(', ');
  return files.length > NAMED ? `${names} and ${files.length - NAMED} more` : names;
};

export async function readChanges(github: GitHub, pr: Pull): Promise<Changes> {
  const repo = pr.base.repo.full_name;
  const [listed, compared] = await Promise.all([
    github.call(`/repos/${repo}/pulls/${pr.number}/files?per_page=${PER_PAGE}`),
    github.call(`/repos/${repo}/compare/${encodeURIComponent(pr.base.ref)}...${pr.head.sha}?per_page=1`),
  ]);
  return { files: fileList.safeParse(listed.data).data ?? null, behind: comparison.safeParse(compared.data).data?.behind_by ?? null };
}

function proofFact(proof: Proof): Fact {
  if (proof.kind !== 'results') return unknown('Nothing shows what this changes in the app');
  const { criteria, none } = proof.results;
  if (criteria.length === 0) return none === null ? unknown('The pull request lists no criteria') : unknown(`Its author says nothing visible changes: ${none}`);
  const proven = criteria.filter(({ verdict }) => verdict === 'pass').length;
  const text = `${proven} of ${criteria.length} criteria proven on this commit`;
  return proven === criteria.length ? good(text) : care(text);
}

const CHECKS: Record<Checks, Fact> = {
  passed: good('Every check passed on this commit'),
  failed: care('A check failed on this commit'),
  running: unknown('Checks are still running'),
  none: unknown('No checks were found for this commit'),
};

function behindFact(behind: number | null, base: string): Fact {
  if (behind === null) return unknown(`Couldn't compare it with ${base}`);
  if (behind === 0) return good(`Includes everything on ${base}`);
  return care(`${base} has ${counted(behind, 'commit')} that the clips don't include`);
}

function pageFacts(proof: Proof): Fact[] {
  if (proof.kind !== 'results') return [];
  const { pages, criteria } = proof.results;
  if (pages.length === 0) return criteria.length > 0 ? [unknown("Pages that the criteria don't visit weren't looked at")] : [];
  const paths = (wanted: (typeof pages)[number]['look']): string[] => [...new Set(pages.filter(({ look }) => look === wanted).map(({ path }) => path))];
  const [different, unchecked, same] = [paths('different'), paths('unchecked'), paths('same')];
  return [
    ...(different.length > 0 ? [care(`Looks different now: ${different.join(', ')}`)] : []),
    ...(unchecked.length > 0 ? [unknown(`Couldn't compare: ${unchecked.join(', ')}`)] : []),
    ...(same.length > 0 ? [good(`Looks the same: ${same.join(', ')}`)] : []),
  ];
}

function testFacts(files: ChangedFile[]): Fact[] {
  const tests = files.filter(({ filename }) => TEST.test(filename));
  const removed = tests.filter(({ status }) => status === 'removed');
  if (removed.length > 0) return [care(`Deletes ${counted(removed.length, 'test file')}: ${named(removed)}`)];
  if (tests.length > 0) return [good(`Changes ${counted(tests.length, 'test file')} along with the code`)];
  return files.some(({ filename }) => CODE.test(filename)) ? [care('Changes code, but no tests')] : [];
}

function sensitiveFacts(files: ChangedFile[]): Fact[] {
  const code = files.filter(({ filename }) => !TEST.test(filename));
  const touched = SENSITIVE.flatMap(([label, path]) => {
    const matches = code.filter(({ filename, previous_filename: before }) => path.test(filename) || (before !== undefined && path.test(before)));
    const warning = label === DATABASE ? '. Reverting the code may not undo that' : '';
    return matches.length > 0 ? [care(`Touches ${label}: ${named(matches)}${warning}`)] : [];
  });
  return touched.length > 0 ? touched : [good('No file name points to login, payments, the database, dependencies or deploys')];
}

function fileFacts(files: ChangedFile[] | null, total: number): Fact[] {
  if (!files) return [unknown("Couldn't read which files changed")];
  const facts = [...sensitiveFacts(files), ...testFacts(files)];
  if (total <= files.length) return facts;
  return [...facts.filter(({ kind }) => kind === 'care'), unknown(`Only looked at the first ${files.length} of ${total} files`)];
}

export function factsOf({ pr, proof, checks, changes }: { pr: Pull; proof: Proof; checks: Checks; changes: Changes }): Fact[] {
  return [
    proofFact(proof),
    ...pageFacts(proof),
    CHECKS[checks],
    behindFact(changes.behind, pr.base.ref),
    ...fileFacts(changes.files, pr.changed_files),
  ];
}
