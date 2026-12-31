import { z } from 'zod';
import type { Fetcher } from '../server/access.ts';

export interface FakePr {
  repo: string;
  number: number;
  title: string;
  body: string;
  sha: string;
  head: string;
  base: string;
  mergeStates: string[];
  reviewers: string[];
  teams: string[];
  dismissed: boolean;
  checks: 'success' | 'failure' | 'skipped' | 'none' | null;
  jobs: Record<string, string>;
  outside?: { checks?: Record<string, string | null>; statuses?: string[] };
  results: object | null;
  versions?: object;
  recording?: string;
  state: 'open' | 'closed';
  fork: boolean;
  hidden: boolean;
  files: { filename: string; status: string; previous_filename?: string; patch?: string; changes?: number; sha?: string }[] | null;
  behind: number | null;
  commits: { sha: string; parents: string[] }[];
}

export interface FakeGitHub {
  prs: FakePr[];
  fetcher: Fetcher;
  writes: { call: string; body: unknown }[];
}

interface Options {
  prs: FakePr[];
  withoutDoubletake?: string[];
  failing?: (call: string) => number | null;
  clip?: (file: string) => Promise<Uint8Array<ArrayBuffer>>;
}

interface Call {
  repo: string;
  rest: string;
  method: string;
  query: URLSearchParams;
  body: unknown;
}

const DEFAULT_BRANCH = 'main';
const API = 'https://api.github.com';
const rebase = z.object({ base: z.string() });
const mergeAt = z.object({ sha: z.string() });
const reviewAt = z.object({ commit_id: z.string(), event: z.literal('APPROVE') });
export const TOKEN_OWNER = 'owner';

export function fakePr(extra: Partial<FakePr> & Pick<FakePr, 'number'>): FakePr {
  const number = extra.number;
  return {
    repo: 'acme/site',
    title: `PR ${number}`,
    body: '',
    sha: number.toString(16).padStart(8, 'abcdef00').padEnd(40, '0'),
    head: `branch-${number}`,
    base: DEFAULT_BRANCH,
    mergeStates: ['clean'],
    reviewers: [],
    teams: [],
    dismissed: false,
    checks: 'success',
    jobs: {},
    results: null,
    state: 'open',
    fork: false,
    hidden: false,
    files: [{ filename: 'src/page.ts', status: 'modified' }],
    behind: 0,
    commits: [],
    ...extra,
  };
}

const notFound = (): Response => Response.json({ message: 'Not Found' }, { status: 404 });

function pullJson(pr: FakePr): object {
  const [mergeable_state] = pr.mergeStates;
  if (pr.mergeStates.length > 1) pr.mergeStates.shift();
  return {
    number: pr.number, state: pr.state, title: pr.title, body: pr.body, mergeable_state,
    requested_reviewers: pr.reviewers.map((login) => ({ login })),
    requested_teams: pr.teams.map((slug) => ({ slug })),
    additions: 12, deletions: 4, changed_files: pr.files?.length ?? 1,
    html_url: `https://github.com/${pr.repo}/pull/${pr.number}`,
    head: { sha: pr.sha, ref: pr.head, repo: { full_name: pr.fork ? 'someone/fork' : pr.repo } },
    base: { ref: pr.base, repo: { full_name: pr.repo, default_branch: DEFAULT_BRANCH, private: pr.hidden } },
  };
}

function mergePull(pr: FakePr, body: unknown): Response {
  if (mergeAt.parse(body).sha !== pr.sha) return Response.json({ message: 'Head branch was modified.' }, { status: 409 });
  const waitsFor = [...pr.reviewers, ...pr.teams];
  if (waitsFor.length > 0) return Response.json({ message: `Waiting on code owner review from ${waitsFor.join(', ')}.` }, { status: 405 });
  pr.state = 'closed';
  return Response.json({ merged: true });
}

function reviewPull(pr: FakePr, body: unknown): Response {
  if (reviewAt.parse(body).commit_id === pr.sha) pr.reviewers = pr.reviewers.filter((login) => login !== TOKEN_OWNER);
  return Response.json({ state: 'APPROVED' });
}

const reviewsOf = (pr: FakePr): Response => Response.json(pr.dismissed ? [{ user: { login: TOKEN_OWNER }, state: 'DISMISSED' }] : []);

function onePull(pr: FakePr | undefined, { rest, method, body }: Call): Response {
  if (!pr) return notFound();
  if (rest.endsWith('/files')) return pr.files ? Response.json(pr.files) : notFound();
  if (rest.endsWith('/commits')) return Response.json(pr.commits);
  if (rest.endsWith('/merge')) return mergePull(pr, body);
  if (rest.endsWith('/reviews')) return method === 'GET' ? reviewsOf(pr) : reviewPull(pr, body);
  if (method === 'PATCH') pr.base = rebase.parse(body).base;
  return Response.json(pullJson(pr));
}

function matching(prs: FakePr[], query: URLSearchParams): FakePr[] {
  const head = query.get('head')?.split(':')[1];
  const base = query.get('base');
  return prs.filter((pr) => pr.state === 'open' && (head ? pr.head === head && !pr.fork : pr.base === base));
}

function pageOf(prs: FakePr[], query: URLSearchParams): FakePr[] {
  const [size, page] = [Number(query.get('per_page')), Number(query.get('page'))];
  return prs.slice((page - 1) * size, page * size);
}

function runsOf(pr: FakePr | undefined): object {
  return { workflow_runs: pr && pr.checks !== 'none' ? [{ id: pr.number, workflow_id: 1, status: pr.checks ? 'completed' : 'in_progress', conclusion: pr.checks }] : [] };
}

const jobsOf = (pr: FakePr | undefined): object => ({ jobs: Object.entries(pr?.jobs ?? {}).map(([name, conclusion]) => ({ name, conclusion })) });

const inActions = ({ checks }: FakePr): object[] => (checks === 'none' ? [] : [{ status: 'completed', conclusion: checks, app: { slug: 'github-actions' } }]);

const outsideOf = (pr: FakePr | undefined): object => ({
  check_runs: [...(pr ? inActions(pr) : []), ...Object.entries(pr?.outside?.checks ?? {}).map(([slug, conclusion]) => ({ status: conclusion ? 'completed' : 'in_progress', conclusion, app: { slug } }))],
  statuses: (pr?.outside?.statuses ?? []).map((state) => ({ state })),
});

function checksIn(prs: FakePr[], { rest, query }: Call): object {
  if (rest === 'actions/runs') return runsOf(prs.find((pr) => pr.sha === query.get('head_sha')));
  if (rest.endsWith('/jobs')) return jobsOf(prs.find((pr) => rest === `actions/runs/${pr.number}/jobs`));
  return outsideOf(prs.find((pr) => rest.includes(pr.sha)));
}

const comparedWith = (pr: FakePr | undefined): Response => (pr && pr.behind !== null ? Response.json({ behind_by: pr.behind }) : notFound());

function recordingAt(prs: FakePr[], { repo, rest, query }: Call): { pr: FakePr | undefined; file: string } {
  const [, number = '', sha = '-', file = ''] = /^contents\/pr-(\d+)\/(\w{7})(?:\/(.+))?$/.exec(rest) ?? [];
  const stored = query.get('ref') === `refs/doubletake/pr-${number}`;
  return { file, pr: prs.find((pr) => stored && pr.repo === repo && pr.number === Number(number) && pr.sha.startsWith(sha)) };
}

const filesOf = ({ versions, recording = 'first' }: FakePr): object[] => [{ name: versions ? 'versions.json' : '1-after.webp', sha: recording }];

export function fakeGitHub({ prs, withoutDoubletake = [], failing = () => null, clip }: Options): FakeGitHub {
  const writes: FakeGitHub['writes'] = [];
  const contents = async (call: Call): Promise<Response> => {
    const { pr, file } = recordingAt(prs, call);
    if (!pr?.results && !pr?.versions) return notFound();
    if (!file) return Response.json(filesOf(pr));
    if (file.endsWith('.json')) return Response.json({ sha: pr.sha, ...pr.results, ...pr.versions });
    return clip ? clip(file).then((bytes) => new Response(bytes), notFound) : notFound();
  };
  const answer = async (call: Call): Promise<Response> => {
    const { repo, rest, query } = call;
    const inRepo = prs.filter((pr) => pr.repo === repo);
    if (rest === 'pulls') return Response.json(matching(inRepo, query).map(({ number }) => ({ number })));
    if (rest.startsWith('pulls/')) return onePull(inRepo.find((pr) => pr.number === Number(rest.split('/')[1])), call);
    if (rest.startsWith('compare/')) return comparedWith(inRepo.find((pr) => rest.endsWith(pr.sha)));
    if (rest.startsWith('contents/')) return contents(call);
    if (rest.startsWith('git/matching-refs/')) return Response.json(withoutDoubletake.includes(repo) ? [] : [{ ref: 'refs/doubletake/pr-1' }]);
    if (/^(?:actions|commits)\//.test(rest)) return Response.json(checksIn(inRepo, call));
    return call.method === 'GET' ? notFound() : new Response(null, { status: 204 });
  };
  const fetcher: Fetcher = async (url, init = {}) => {
    const { pathname, searchParams: query } = new URL(url);
    const method = init.method ?? 'GET';
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    if (method !== 'GET') writes.push({ call: `${method} ${pathname}`, body });
    if (pathname === '/user') return Response.json({ login: TOKEN_OWNER });
    if (pathname === '/search/issues') return Response.json({ items: pageOf(prs.filter((pr) => pr.state === 'open'), query).map((pr) => ({ number: pr.number, repository_url: `${API}/repos/${pr.repo}` })) });
    const [, repo = '', rest = ''] = /^\/repos\/([^/]+\/[^/]+)\/?(.*)$/.exec(pathname) ?? [];
    return answer({ repo, rest, method, query, body });
  };
  const refusing: Fetcher = async (url, init = {}) => {
    const status = failing(`${init.method ?? 'GET'} ${url}`);
    return status === null ? fetcher(url, init) : Response.json({ message: status === 403 ? 'Resource not accessible by personal access token' : 'Refused.' }, { status });
  };
  return { prs, fetcher: refusing, writes };
}
