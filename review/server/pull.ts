import { z } from 'zod';
import type { GitHub, Target } from './github.ts';

const pull = z.object({
  number: z.number(),
  state: z.string(),
  title: z.string(),
  body: z.string().nullish(),
  mergeable_state: z.string().default('unknown'),
  html_url: z.string(),
  additions: z.number().default(0),
  deletions: z.number().default(0),
  changed_files: z.number().default(0),
  requested_reviewers: z.array(z.object({ login: z.string() })).default([]),
  requested_teams: z.array(z.unknown()).default([]),
  head: z.object({ sha: z.string(), ref: z.string(), repo: z.object({ full_name: z.string() }).nullish() }),
  base: z.object({ ref: z.string(), repo: z.object({ full_name: z.string(), default_branch: z.string(), private: z.boolean().default(true) }) }),
});
export type Pull = z.infer<typeof pull>;

const numbered = z.array(z.object({ number: z.number() }));

export async function readPull(github: GitHub, { repo, number }: Target): Promise<Pull | null> {
  return pull.safeParse((await github.call(`/repos/${repo}/pulls/${number}`)).data).data ?? null;
}

const account = z.object({ login: z.string() });

export async function waitsForMyReview(github: GitHub, pr: Pull): Promise<boolean> {
  const [reviewer, ...others] = pr.requested_reviewers;
  if (pr.mergeable_state !== 'blocked' || !reviewer || others.length + pr.requested_teams.length > 0) return false;
  const me = account.safeParse((await github.call('/user')).data).data?.login;
  return reviewer.login === me;
}

export async function openPulls(github: GitHub, repo: string, filter: { head: string } | { base: string }): Promise<number[]> {
  const query = new URLSearchParams({ state: 'open', per_page: '100', ...filter });
  const listed = numbered.safeParse((await github.call(`/repos/${repo}/pulls?${query}`)).data).data ?? [];
  return listed.map(({ number }) => number);
}

export async function stackedOn(github: GitHub, pr: Pull): Promise<string | null> {
  const { ref, repo } = pr.base;
  if (ref === repo.default_branch) return null;
  const below = await openPulls(github, repo.full_name, { head: `${repo.full_name.split('/')[0]}:${ref}` });
  return below.length > 0 ? ref : null;
}
