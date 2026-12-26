import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { answerSchema, commentFor, earlierIn, isVerdict, keyFor, logFor, readRun, stands } from './verdict.ts';

const MODEL = 'claude-sonnet-5-6';
const MAX_USD = '3';
const TIME_LIMIT_MS = 15 * 60_000;
const PER_PAGE = 100;
const BOT = 'github-actions[bot]';

const PROMPT = readFileSync(join(import.meta.dirname, 'prompt.md'), 'utf8');
const event = z.object({ pull_request: z.object({ number: z.number() }), repository: z.object({ full_name: z.string() }) });
const comments = z.array(z.object({ id: z.number(), body: z.string(), user: z.object({ login: z.string() }) }));
const asked = z.object({ key: z.string(), reuse: z.boolean() });
const env = (name: string): string => process.env[name] ?? '';

export async function github(path: string, method = 'GET', body?: object): Promise<unknown> {
  const { repository } = event.parse(JSON.parse(readFileSync(env('GITHUB_EVENT_PATH'), 'utf8')));
  const response = await fetch(`https://api.github.com/repos/${repository.full_name}${path}`, {
    method,
    headers: { authorization: `Bearer ${env('GH_TOKEN')}`, accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(10_000),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${method} ${path}`);
  return response.json();
}

const pullNumber = (): number => event.parse(JSON.parse(readFileSync(env('GITHUB_EVENT_PATH'), 'utf8'))).pull_request.number;

export async function verdictComment(page = 1): Promise<{ id: number; body: string } | null> {
  const listed = comments.parse(await github(`/issues/${pullNumber()}/comments?per_page=${PER_PAGE}&page=${page}`));
  const found = listed.find(({ user, body }) => user.login === BOT && isVerdict(body));
  if (found) return found;
  return listed.length < PER_PAGE ? null : verdictComment(page + 1);
}

function git(folder: string, args: string[], input = ''): string {
  const { stdout, status, stderr } = spawnSync('git', ['-C', folder, ...args], { encoding: 'utf8', input, maxBuffer: 256 * 1024 * 1024 });
  if (status !== 0) throw new Error(stderr);
  return stdout;
}

export function changeId(head: string, base: string): string {
  return git(head, ['patch-id', '--verbatim'], git(head, ['diff', '--binary', base, 'HEAD'])).split(' ')[0] ?? '';
}

async function ask(): Promise<void> {
  const { body } = z.object({ body: z.string().nullable() }).parse(await github(`/pulls/${pullNumber()}`));
  const comment = await verdictComment();
  const earlier = comment && earlierIn(comment.body);
  const key = keyFor([changeId('work/head', git('work/base', ['rev-parse', 'HEAD']).trim()), body ?? '', PROMPT, MODEL]);
  const reuse = stands(earlier, key);
  writeFileSync('work/description.md', body ?? '');
  if (earlier && earlier.verdict !== 'pass') writeFileSync('work/earlier.json', JSON.stringify(earlier, null, 2));
  mkdirSync('out', { recursive: true });
  writeFileSync('out/asked.json', JSON.stringify({ key, reuse }));
  appendFileSync(env('GITHUB_OUTPUT'), `go=${!reuse}\n`);
}

function tryOut(): void {
  const args = ['-p', '--model', MODEL, '--max-budget-usd', MAX_USD, '--output-format', 'json', '--json-schema', JSON.stringify(answerSchema), '--allowedTools', 'Bash,Read,Write,Edit,Glob,Grep'];
  const { stdout } = spawnSync('claude', args, { cwd: 'work', input: PROMPT, encoding: 'utf8', timeout: TIME_LIMIT_MS, stdio: ['pipe', 'pipe', 'inherit'] });
  writeFileSync('out/run.json', stdout);
}

async function tell(): Promise<void> {
  const { key, reuse } = asked.parse(JSON.parse(readFileSync('out/asked.json', 'utf8')));
  const comment = await verdictComment();
  const earlier = comment && earlierIn(comment.body);
  if (reuse && earlier && stands(earlier, key)) {
    console.log(`Nothing changed since the last verdict.\nVerdict: ${earlier.verdict}. ${earlier.problem}`);
    process.exitCode = earlier.verdict === 'pass' ? 0 : 1;
    return;
  }
  const { verdict, cost, seconds } = readRun(existsSync('out/run.json') ? readFileSync('out/run.json', 'utf8') : '');
  const body = { body: commentFor(verdict, key) };
  await (comment ? github(`/issues/comments/${comment.id}`, 'PATCH', body) : github(`/issues/${pullNumber()}/comments`, 'POST', body));
  console.log(`Took ${seconds} seconds and $${cost.toFixed(2)}.\n${logFor(verdict)}`);
  process.exitCode = verdict.verdict === 'pass' ? 0 : 1;
}

const STEPS: Record<string, () => Promise<void> | void> = { ask, try: tryOut, tell };
await STEPS[process.argv[2] ?? '']?.();
