import { z } from 'zod';
import type { Answer, GitHub } from './github.ts';

export const FAILED = new Set(['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure']);

const runList = z.object({
  workflow_runs: z.array(z.object({ id: z.number(), workflow_id: z.number(), status: z.string(), conclusion: z.string().nullable() })),
});
const jobList = z.object({ jobs: z.array(z.object({ name: z.string(), conclusion: z.string().nullable() })) });

type Run = z.infer<typeof runList>['workflow_runs'][number];
type Job = z.infer<typeof jobList>['jobs'][number];
type JobsOf = (runId: number) => Promise<Job[]>;

export type Checks = 'passed' | 'skipped' | 'failed' | 'running' | 'none';

export const ran = (checks: Checks): boolean => checks !== 'none' && checks !== 'skipped';
export const finished = (checks: Checks): boolean => checks === 'passed' || checks === 'skipped';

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
  if (runs.some((run) => run.status !== 'completed')) return 'running';
  return runs.every(({ conclusion }) => conclusion === 'skipped') ? 'skipped' : 'passed';
}

export function readable({ ok, status, data }: Answer): unknown {
  if (!ok) throw new Error(`GitHub answered ${status} to the question about its checks.`);
  return data;
}

const jobsIn = (github: GitHub, repo: string): JobsOf => async (id) => jobList.parse(readable(await github.call(`/repos/${repo}/actions/runs/${id}/jobs?filter=latest&per_page=100`))).jobs;

async function runsOn(github: GitHub, repo: string, sha: string): Promise<Run[]> {
  return runList.parse(readable(await github.call(`/repos/${repo}/actions/runs?head_sha=${sha}&per_page=100`))).workflow_runs;
}

export async function passedJobs(github: GitHub, { repo, sha, names }: { repo: string; sha: string; names: string[] }): Promise<string[]> {
  if (names.length === 0) return [];
  const jobs = await Promise.all((await runsOn(github, repo, sha)).map(({ id }) => jobsIn(github, repo)(id)));
  const passed = jobs.flat().filter(({ conclusion }) => conclusion === 'success').map(({ name }) => name);
  return names.filter((wanted) => passed.some((name) => name === wanted || name.startsWith(`${wanted} (`)));
}

export async function checksOf(github: GitHub, repo: string, sha: string): Promise<Checks> {
  return judgeRuns(await runsOn(github, repo, sha), jobsIn(github, repo));
}
