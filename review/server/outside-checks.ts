import { z } from 'zod';
import { FAILED, readable, type Checks } from './checks.ts';
import { refusalText, type Answer, type GitHub } from './github.ts';

const checkRuns = z.object({ check_runs: z.array(z.object({ status: z.string(), conclusion: z.string().nullable(), app: z.object({ slug: z.string() }).nullable() })) });
const combined = z.object({ statuses: z.array(z.object({ state: z.string() })) });

const allowed = (answer: Answer): unknown => (answer.status === 403 && /not accessible/i.test(refusalText(answer)) ? null : readable(answer));

async function outcomesOf(github: GitHub, repo: string, sha: string): Promise<string[]> {
  const [runs, statuses] = await Promise.all([
    github.call(`/repos/${repo}/commits/${sha}/check-runs?per_page=100`),
    github.call(`/repos/${repo}/commits/${sha}/status?per_page=100`),
  ]);
  const outside = (checkRuns.safeParse(allowed(runs)).data?.check_runs ?? []).filter(({ app }) => app?.slug !== 'github-actions');
  return [
    ...outside.map(({ status, conclusion }) => (status === 'completed' ? (conclusion ?? 'failure') : 'pending')),
    ...(combined.safeParse(allowed(statuses)).data?.statuses ?? []).map(({ state }) => (state === 'error' ? 'failure' : state)),
  ];
}

export async function withOutside(checks: Checks, github: GitHub, { repo, sha }: { repo: string; sha: string }): Promise<Checks> {
  const outcomes = await outcomesOf(github, repo, sha);
  if (outcomes.some((outcome) => FAILED.has(outcome))) return 'failed';
  if (outcomes.includes('pending')) return 'running';
  return outcomes.includes('success') ? 'passed' : checks;
}
