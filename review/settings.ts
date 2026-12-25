import { z } from 'zod';

const repoName = z.string().regex(/^[\w-]+\/(?!\.\.?$)[\w.-]+$/, 'Write a repo as owner/name.');
const branch = z.string().regex(/^(?!.*\.\.)[\w][\w./-]*$/, 'Not a branch name.');
const host = z.string().regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/, 'Write the hostname only, such as review.example.com.');
const label = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,56}[a-z0-9])?$/, 'Use lowercase letters, digits and dashes.');

const show = z.union([
  z.strictObject({ owner: z.string().regex(/^[\w-]+$/, 'Write the account name only.') }),
  z.strictObject({ repos: z.array(repoName).min(1) }),
]);

const sendBack = z.discriminatedUnion('via', [
  z.strictObject({ via: z.literal('comment') }),
  z.strictObject({ via: z.literal('dispatch'), repo: repoName }),
]);

const settings = z.strictObject({
  $schema: z.string().optional(),
  title: z.string().trim().min(1).max(40).default('Doubletake'),
  show,
  hostname: host.nullable().default(null),
  cloudflareProject: label,
  accessTeam: label,
  clipsBranch: branch.default('doubletake-clips'),
  summaryWordLimit: z.number().int().positive().nullable().default(null),
  mergeMethod: z.enum(['merge', 'squash', 'rebase']).default('merge'),
  proofChecks: z.record(repoName, z.array(z.string().min(1)).min(1)).default({}),
  nothingToCompare: z.enum(['show', 'hide']).default('show'),
  textProof: z.record(repoName, z.array(z.string().min(1))).default({}),
  mergeWithoutProof: z.boolean().default(false),
  deleteMergedBranch: z.boolean().default(true),
  sendBack: sendBack.default({ via: 'comment' }),
});

export type Settings = z.infer<typeof settings>;
export type SendBack = Settings['sendBack'];

const same = (a: string | undefined, b: string): boolean => a?.toLowerCase() === b.toLowerCase();

export function shows({ show: wanted }: Pick<Settings, 'show'>, repo: string): boolean {
  if (!repoName.safeParse(repo).success) return false;
  return 'owner' in wanted ? same(repo.split('/')[0], wanted.owner) : wanted.repos.some((name) => same(name, repo));
}

const listFor = (lists: Record<string, string[]>, repo: string): string[] | undefined => Object.entries(lists).find(([name]) => same(name, repo))?.[1];

export const proofChecksOf = ({ proofChecks }: Pick<Settings, 'proofChecks'>, repo: string): string[] => listFor(proofChecks, repo) ?? [];

const WILDCARDS: Record<string, string> = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' };

function matches(path: string, glob: string): boolean {
  const pattern = glob.replace(/\*\*\/|\*\*|\*|[\\^$.+?()[\]{}|]/g, (part) => WILDCARDS[part] ?? `\\${part}`);
  return new RegExp(`^${pattern}$`).test(path);
}

export function asksAboutText({ textProof }: Pick<Settings, 'textProof'>, repo: string, paths: string[]): boolean {
  const globs = listFor(textProof, repo);
  return globs === undefined || paths.some((path) => globs.some((glob) => matches(path, glob)));
}

interface SentBack {
  head: { repo?: { full_name: string } | null | undefined };
  base: { repo: { full_name: string; private: boolean } };
}

export function sendBackFor({ sendBack: by }: Pick<Settings, 'sendBack'>, { head, base: { repo } }: SentBack): SendBack {
  if (by.via === 'comment') return by;
  const secret = repo.private && !same(by.repo, repo.full_name);
  return secret || head.repo?.full_name !== repo.full_name ? { via: 'comment' } : by;
}

export function parseSettings(text: string): Settings {
  const parsed = settings.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error(`The settings are not valid:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
