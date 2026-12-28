import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT_VERSION } from '../../format/results.ts';
import type { Fetcher } from './access.ts';
import { checksOf, judgeRuns } from './checks.ts';
import { github, refusal } from './github.ts';
import { readProof, readRecording } from './proof.ts';

const SHA = 'abcdef1234';
const commit = { repo: 'acme/site', number: 7, sha: SHA };
const valid = { version: FORMAT_VERSION, sha: SHA, baseSha: null, preview: null, problems: [], none: 'docs only', criteria: [], pages: [] };

function serving(routes: Record<string, () => Response>): { fetcher: Fetcher; asked: Request[] } {
  const asked: Request[] = [];
  const fetcher: Fetcher = async (url, init) => {
    asked.push(new Request(url, init));
    const route = Object.keys(routes).find((path) => url.startsWith(`https://api.github.com/repos/acme/site${path}`));
    return route ? (routes[route]?.() ?? Response.error()) : Response.json({ message: 'Not Found' }, { status: 404 });
  };
  return { fetcher, asked };
}

const proofFrom = (routes: Record<string, () => Response>) => readProof(github('t0ken', serving(routes).fetcher), commit);

await test('proof is read from the ref of its pull request with the token, by PR and commit', async () => {
  const { fetcher, asked } = serving({ '/contents/pr-7/abcdef1/results.json?ref=refs%2Fdoubletake%2Fpr-7': () => Response.json(valid) });
  const proof = await readProof(github('t0ken', fetcher), commit);
  assert.equal(proof.kind, 'results');
  assert.equal(asked[0]?.headers.get('authorization'), 'Bearer t0ken');
  assert.equal(asked[0]?.headers.get('accept'), 'application/vnd.github.raw+json');
});

await test('proof that is damaged, from another version or for another commit is broken, not missing', async () => {
  const wrong = [() => new Response('<html>'), () => Response.json({ ...valid, version: 99 }), () => Response.json({ ...valid, sha: 'abcdef1999' })];
  for (const answer of wrong) assert.equal((await proofFrom({ '/contents/': answer })).kind, 'broken');
});

await test('no proof yet, no Doubletake in the repo, and a GitHub error are told apart', async () => {
  assert.equal((await proofFrom({ '/git/matching-refs/doubletake/pr-': () => Response.json([{ ref: 'refs/doubletake/pr-3' }]) })).kind, 'pending');
  assert.equal((await proofFrom({ '/git/matching-refs/doubletake/pr-': () => Response.json([]) })).kind, 'none');
  assert.equal((await proofFrom({ '/contents/': () => new Response('', { status: 502 }) })).kind, 'broken');
  assert.equal((await proofFrom({ '/git/matching-refs/': () => new Response('', { status: 403 }) })).kind, 'broken');
});

await test('a recording that lands while it is read keeps the older list of files, so it never counts as seen', async () => {
  let files = [{ name: '1-after.webp', sha: 'first' }];
  const routes = {
    '/contents/pr-7/abcdef1/results.json': () => { files = [{ name: '1-after.webp', sha: 'second' }]; return Response.json(valid); },
    '/contents/pr-7/abcdef1?': () => Response.json(files),
  };
  const read = () => readRecording(github('t0ken', serving(routes).fetcher), commit);
  assert.equal((await read()).files[0]?.sha, 'first');
  assert.equal((await read()).files[0]?.sha, 'second');
});

await test('a recording that GitHub fails to list is broken, not missing', async () => {
  const recording = await readRecording(github('t0ken', serving({ '/contents/': () => new Response('', { status: 502 }) }).fetcher), commit);
  assert.deepEqual(recording, { files: [], proof: { kind: 'broken', why: "The proof can't be read: GitHub answered 502." } });
});

const CI = 1;
const SIZE = 2;
const run = (id: number, workflow_id: number, conclusion: string | null) => ({ id, workflow_id, status: conclusion ? 'completed' : 'in_progress', conclusion });
type Jobs = Record<number, { name: string; conclusion: string | null }[]>;
const judge = (runs: ReturnType<typeof run>[], jobs: Jobs = {}) => judgeRuns(runs, async (id) => jobs[id] ?? []);

await test('one failed workflow fails the checks, and an unfinished one keeps them running', async () => {
  assert.equal(await judge([run(1, CI, 'failure'), run(2, SIZE, 'skipped')]), 'failed');
  assert.equal(await judge([run(1, CI, 'timed_out')]), 'failed');
  assert.equal(await judge([run(1, CI, null), run(2, SIZE, 'success')]), 'running');
  assert.equal(await judge([run(1, CI, 'skipped'), run(2, SIZE, 'neutral')]), 'passed');
  assert.equal(await judge([]), 'none');
});

await test('a failed job stops counting once a later run of the same workflow passes it', async () => {
  const jobs: Jobs = {
    1: [{ name: 'size', conclusion: 'failure' }, { name: 'check', conclusion: 'success' }],
    2: [{ name: 'size', conclusion: 'success' }, { name: 'check', conclusion: 'skipped' }],
    3: [{ name: 'check', conclusion: 'failure' }],
    4: [{ name: 'check', conclusion: 'skipped' }],
  };
  assert.equal(await judge([run(2, CI, 'success'), run(1, CI, 'failure')], jobs), 'passed');
  assert.equal(await judge([run(3, CI, 'failure'), run(4, CI, 'success')], jobs), 'failed');
  assert.equal(await judge([run(2, CI, 'success'), run(3, CI, 'failure')], jobs), 'failed');
});

await test('checks are read for the exact commit', async () => {
  const { fetcher, asked } = serving({ '/actions/runs?': () => Response.json({ workflow_runs: [run(1, CI, 'failure')] }) });
  assert.equal(await checksOf(github('t', fetcher), 'acme/site', SHA), 'failed');
  assert.match(asked[0]?.url ?? '', /head_sha=abcdef1234/);
});

await test('GitHub being away or answering with a page is an answer, not a crash', async () => {
  const away = github('t', async () => { throw new TypeError('fetch failed'); });
  assert.equal((await away.call('/x')).status, 504);
  const page = github('t', async () => new Response('Unavailable', { status: 503 }));
  assert.deepEqual(await page.call('/x'), { ok: false, status: 503, data: null, needs: null });
});

await test('a refused write says which permission is missing', () => {
  const blocked = { ok: false, status: 403, needs: 'contents=write,pull_requests=write', data: null };
  assert.equal(refusal('acme/site', blocked).message, 'The GitHub token may not write to acme/site. It needs contents=write, pull_requests=write.');
  assert.equal(refusal('acme/site', { ok: false, status: 405, needs: null, data: { message: 'Not mergeable' } }).message, 'Not mergeable');
  assert.equal(refusal('acme/site', { ok: false, status: 500, needs: null, data: null }).message, 'GitHub answered 500.');
});
