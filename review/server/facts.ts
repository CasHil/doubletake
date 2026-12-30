import { z } from 'zod';
import { alsoDifferent, inPart, type Results } from '../../format/results.ts';
import { watchedIn } from '../../format/watched.ts';
import type { Fact } from '../shared/card.ts';
import type { Checks } from './checks.ts';
import type { GitHub } from './github.ts';
import type { Proof } from './proof.ts';
import type { Pull } from './pull.ts';

const PER_PAGE = 100;
const NAMED = 3;

const fileList = z.array(z.object({ filename: z.string(), status: z.string(), previous_filename: z.string().optional(), patch: z.string().optional(), changes: z.number().default(0), sha: z.string().nullish().transform((sha) => sha ?? undefined) }));
export const comparison = z.object({ behind_by: z.number() });

export type ChangedFile = z.infer<typeof fileList>[number];

export interface Changes {
  files: ChangedFile[] | null;
  behind: number | null;
}

const DEPENDENCY_FILES = [
  String.raw`package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-(lock|workspace)\.yaml|yarn\.lock|bun\.lockb?|deno\.(jsonc?|lock)`,
  String.raw`requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|uv\.lock|Pipfile(\.lock)?`,
  String.raw`Gemfile(\.lock)?|[^/]+\.gemspec|composer\.(json|lock)`,
  String.raw`go\.(mod|sum)|Cargo\.(toml|lock)`,
  String.raw`pom\.xml|build\.gradle(\.kts)?|gradle\.lockfile|libs\.versions\.toml`,
  String.raw`[^/]+\.(cs|fs|vb)proj|packages\.lock\.json|Directory\.Packages\.props`,
  String.raw`mix\.(exs|lock)|Package\.(swift|resolved)|pubspec\.(yaml|lock)`,
];
const SENSITIVE: [label: string, path: RegExp][] = [
  ['the database', /(^|\/)(migrations?|migrate|prisma|drizzle|alembic)\/|\.sql$/i],
  ['login or permissions', /(^|[/._-])(auth(n|z|enticat\w*|oriz\w*)?|login|session|permissions?|access|oauth|sso)([/._-]|$)/i],
  ['payments', /(^|[/._-])(payments?|billing|checkout|invoices?)([/._-]|$)/i],
  ['checks and deploys', /^\.github\/|(^|\/)(\.gitlab-ci\.yml|Jenkinsfile|Dockerfile[^/]*|docker-compose[^/]*|wrangler\.\w+)$|\.tf$/],
  ['dependencies', new RegExp(String.raw`(^|/)(${DEPENDENCY_FILES.join('|')})$`, 'i')],
];
const DATABASE = SENSITIVE[0]?.[0];
const TEST = /(^|\/)(tests?|__tests__|specs?|e2e|cypress)\/|[._-](test|spec)\.\w+$|(^|\/)test_[^/]+\.py$/i;
const RUST = /\.rs$/;
const RUST_TEST = /^#\[(\w+::)*test\b|^#\[cfg\(test\)\]/;
const CODE = /\.(tsx?|jsx?|[cm][jt]s|vue|svelte|astro|css|scss|html|php|py|rb|go|rs|java|kt|cs|ex|exs|swift)$/i;

const factOf = (kind: Fact['kind']) => (label: string, detail: string | null = null): Fact => ({ kind, label, detail });
const good = factOf('good');
const care = factOf('care');
const unknown = factOf('unknown');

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

function resultFacts({ criteria, none, pages }: Results): Fact[] {
  if (criteria.length === 0 && none === null) return [unknown('No criteria in the description')];
  if (criteria.length === 0) return pages.length > 0 ? [] : [unknown('Its author says nothing visible changes', none)];
  const proven = criteria.filter(({ verdict }) => verdict === 'pass').length;
  return [proven === criteria.length ? good(`${proven} ${proven === 1 ? 'criterion' : 'criteria'} proven`) : care(`${proven} of ${criteria.length} criteria proven`)];
}

function proofFacts(proof: Proof): Fact[] {
  if (proof.kind === 'text') return [good('Only text changes', 'Every changed line is below')];
  if (proof.kind === 'checks') return [];
  if (proof.kind !== 'results') return [unknown('Nothing shows what this changes')];
  return resultFacts(proof.results);
}

const CHECKS: Record<Checks, Fact> = {
  passed: good('Checks passed'),
  skipped: unknown('Every check was skipped'),
  failed: care('A check failed'),
  running: unknown('Checks are still running'),
  none: unknown('No checks found'),
};

function behindFacts(behind: number | null, base: string, proof: Proof): Fact[] {
  if (behind === null) return [unknown(`Not compared with ${base}`)];
  if (behind === 0) return [good(`Up to date with ${base}`)];
  if (proof.kind !== 'results' || proof.results.criteria.length + proof.results.pages.length === 0) return [];
  const missing = proof.results.criteria.length > 0 ? 'clips' : 'pictures';
  return [care(`${base} has moved on`, `The ${missing} don't include ${counted(behind, 'newer commit')}`)];
}

function differentPages(all: string[], uncovered: string[]): string {
  if (uncovered.length === 0) return all.join(', ');
  return uncovered.length === all.length ? `No new criterion covers ${all.join(', ')}` : `${all.join(', ')}. No new criterion covers ${uncovered.join(', ')}`;
}

function pageFacts(proof: Proof): Fact[] {
  if (proof.kind !== 'results') return [];
  const { pages, criteria } = proof.results;
  const also = alsoDifferent(proof.results);
  const watched = watchedIn(proof.results);
  const ends = also.criteria.map(({ title }) => care('A criterion ends with a different picture', title));
  if (pages.length === 0) return criteria.length > 0 ? [...ends, unknown('Other pages not compared', 'Only the pages in the criteria were opened')] : [];
  const pathsOf = (found: typeof pages): string[] => [...new Set(found.map(({ path }) => path))];
  const paths = (wanted: (typeof pages)[number]['look']): string[] => pathsOf(pages.filter(({ look }) => look === wanted));
  const [different, unchecked, same] = [paths('different'), paths('unchecked'), pathsOf(pages.filter((page) => page.look === 'same' && !inPart(page)))];
  const partly = pathsOf(pages.filter(inPart));
  const listed = (found: string[], fact: typeof good, label: string): Fact[] => (found.length > 0 ? [fact(`${counted(found.length, 'page')} ${label}`, found.join(', '))] : []);
  return [
    ...ends,
    ...(different.length > 0 ? [care(`${counted(different.length, 'page')} ${different.length === 1 ? 'looks' : 'look'} different`, differentPages(different, criteria.length > 0 ? pathsOf(also.pages.filter((page) => !watched.has(page))) : []))] : []),
    ...listed(unchecked, unknown, 'not compared'),
    ...listed(partly, unknown, 'compared in part, because something on it changes on every visit'),
    ...listed(same, good, same.length === 1 ? 'looks the same' : 'look the same'),
  ];
}

function addsTest({ filename, patch = '' }: ChangedFile): boolean {
  const starting = (sign: string): number => patch.split('\n').filter((line) => line.startsWith(sign) && RUST_TEST.test(line.slice(1).trim())).length;
  return RUST.test(filename) && starting('+') > starting('-');
}

function testFacts(files: ChangedFile[]): Fact[] {
  const tests = files.filter((file) => TEST.test(file.filename) || addsTest(file));
  const removed = tests.filter(({ status }) => status === 'removed');
  if (removed.length > 0) return [care(`Deletes ${counted(removed.length, 'test file')}`, named(removed))];
  if (tests.length > 0) return [good('Tests changed', named(tests))];
  return files.some(({ filename }) => CODE.test(filename)) ? [care('Changes code, but no tests')] : [];
}

function sensitiveFacts(files: ChangedFile[]): Fact[] {
  const code = files.filter(({ filename }) => !TEST.test(filename));
  const touched = SENSITIVE.flatMap(([label, path]) => {
    const matches = code.filter(({ filename, previous_filename: before }) => path.test(filename) || (before !== undefined && path.test(before)));
    const warning = label === DATABASE ? '. Reverting the code may not undo that' : '';
    return matches.length > 0 ? [care(`Changes ${label}`, `${named(matches)}${warning}`)] : [];
  });
  return touched.length > 0 ? touched : [good('No sensitive files', 'No file name points to login, payments, the database, dependencies or deploys')];
}

function fileFacts(files: ChangedFile[] | null, total: number): Fact[] {
  if (!files) return [unknown('Changed files not read')];
  const facts = [...sensitiveFacts(files), ...testFacts(files)];
  if (total <= files.length) return facts;
  return [...facts.filter(({ kind }) => kind === 'care'), unknown(`Only ${files.length} of ${total} files looked at`)];
}

export function factsOf({ pr, proof, checks, changes }: { pr: Pull; proof: Proof; checks: Checks; changes: Changes }): Fact[] {
  return [
    ...proofFacts(proof),
    ...pageFacts(proof),
    ...(proof.kind === 'checks' ? [] : [CHECKS[checks]]),
    ...behindFacts(changes.behind, pr.base.ref, proof),
    ...fileFacts(changes.files, pr.changed_files),
  ];
}
