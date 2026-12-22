import { z } from 'zod';
import type { GitHub } from './github.ts';

const FAILED = new Set(['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure']);

const runList = z.object({
  workflow_runs: z.array(z.object({ id: z.number(), workflow_id: z.number(), status: z.string(), conclusion: z.string().nullable() })),
});
const jobList = z.object({ jobs: z.array(z.object({ name: z.string(), conclusion: z.string().nullable() })) });

type Run = z.infer<typeof runList>['workflow_runs'][number];
type Job = z.infer<typeof jobList>['jobs'][number];
type JobsOf = (runId: number) => Promise<Job[]>;

export type Checks = 'passed' | 'failed' | 'running' | 'none';

const runFailed = (run: Run | undefined): boolean => run?.status === 'completed' && FAILED.has(run.conclusion ?? '');

async function stillFailing(runsOfWorkflow: Run[], jobsOf: JobsOf): Promise<boolean> {
  if (runFailed(runsOfWorkflow.at(-1))) return true;
  if (!runsOfWorkflow.some(runFailed)) return false;
  const latest = new Map<string, string>();
  for (const jobs of await Promise.all(runsOfWorkflow.map((run) => jobsOf(run.id)))) {
    for (const job of jobs) if (job.conclusion !== 'skipped') latest.set(job.name, job.conclusion ?? 'running');
  }
  return [...latest.values()].some((conclusion) => FAILED.has(conclusion));
}

export async function judgeRuns(runs: Run[], jobsOf: JobsOf): Promise<Checks> {
  if (runs.length === 0) return 'none';
  const oldestFirst = runs.toSorted((a, b) => a.id - b.id);
  const workflows = [...Map.groupBy(oldestFirst, (run) => run.workflow_id).values()];
  const failing = await Promise.all(workflows.map((group) => stillFailing(group, jobsOf)));
  if (failing.includes(true)) return 'failed';
  return runs.some((run) => run.status !== 'completed') ? 'running' : 'passed';
}

export async function checksOf(github: GitHub, repo: string, sha: string): Promise<Checks> {
  const listed = await github.call(`/repos/${repo}/actions/runs?head_sha=${sha}&per_page=100`);
  const jobsOf: JobsOf = async (id) => jobList.safeParse((await github.call(`/repos/${repo}/actions/runs/${id}/jobs?filter=latest&per_page=100`)).data).data?.jobs ?? [];
  return judgeRuns(runList.safeParse(listed.data).data?.workflow_runs ?? [], jobsOf);
}
