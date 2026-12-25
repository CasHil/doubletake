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
  const answer = await github.call(`/repos/${repo}/pulls/${number}`);
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to #${number}.`);
  return pull.parse(answer.data);
}

const account = z.object({ login: z.string() });
const reviews = z.array(z.object({ user: account.nullable(), state: z.string() }));

async function dismissed(github: GitHub, pr: Pull, login: string): Promise<boolean> {
  const listed = reviews.safeParse((await github.call(`/repos/${pr.base.repo.full_name}/pulls/${pr.number}/reviews?per_page=100`)).data).data ?? [];
  return listed.findLast(({ user, state }) => user?.login === login && state !== 'COMMENTED')?.state === 'DISMISSED';
}

export async function waitsForMyReview(github: GitHub, pr: Pull): Promise<boolean> {
  const [reviewer, ...others] = pr.requested_reviewers;
  if (pr.mergeable_state !== 'blocked' || others.length + pr.requested_teams.length > 0) return false;
  const me = account.safeParse((await github.call('/user')).data).data?.login;
  if (!me) return false;
  return reviewer ? reviewer.login === me : dismissed(github, pr, me);
}

export async function openPulls(github: GitHub, repo: string, filter: { head: string } | { base: string }): Promise<number[]> {
  const query = new URLSearchParams({ state: 'open', per_page: '100', ...filter });
  const answer = await github.call(`/repos/${repo}/pulls?${query}`);
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to the list of open pull requests.`);
  return numbered.parse(answer.data).map(({ number }) => number);
}

export const headOf = (repo: string, ref: string): string => `${repo.split('/')[0]}:${ref}`;

export async function stackedOn(github: GitHub, pr: Pull): Promise<string | null> {
  const { ref, repo } = pr.base;
  if (ref === repo.default_branch) return null;
  const below = await openPulls(github, repo.full_name, { head: headOf(repo.full_name, ref) });
  return below.length > 0 ? ref : null;
}
