import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { commentFor } from './verdict.ts';
import { github, verdictComment } from './run.ts';

const eventFile = join(mkdtempSync(join(tmpdir(), 'event-')), 'event.json');
writeFileSync(eventFile, JSON.stringify({ pull_request: { number: 7 }, repository: { full_name: 'me/repo' } }));
process.env['GITHUB_EVENT_PATH'] = eventFile;
process.env['GH_TOKEN'] = 'secret';

type Call = { url: string; init: RequestInit };
function answer(replies: Array<{ status?: number; body: unknown }>): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = async (url: URL | RequestInfo, init: RequestInit = {}) => {
    calls.push({ url: url instanceof URL ? url.href : url instanceof Request ? url.url : url, init });
    const { status = 200, body } = replies[calls.length - 1] ?? { status: 500, body: null };
    return new Response(JSON.stringify(body), { status });
  };
  return calls;
}
const verdict = { verdict: 'pass' as const, problem: '', claims: [{ claim: 'a', tried: 'b', saw: 'c', held: true }], notes: '' };
const bot = (id: number, body: string) => ({ id, body, user: { login: 'github-actions[bot]' } });

await test('github talks to the repo of the event, signed in, and sends a body only when given one', async () => {
  const calls = answer([{ body: { ok: 1 } }, { body: {} }]);
  assert.deepEqual(await github('/pulls/7'), { ok: 1 });
  await github('/issues/comments/3', 'PATCH', { body: 'x' });
  assert.equal(calls[0]?.url, 'https://api.github.com/repos/me/repo/pulls/7');
  assert.equal(calls[0]?.init.method, 'GET');
  assert.equal(calls[0]?.init.body, undefined);
  assert.deepEqual(calls[0]?.init.headers, { authorization: 'Bearer secret', accept: 'application/vnd.github+json' });
  assert.equal(calls[1]?.init.method, 'PATCH');
  assert.equal(calls[1]?.init.body, JSON.stringify({ body: 'x' }));
});

await test('github says what GitHub answered when it refuses', async () => {
  answer([{ status: 403, body: {} }]);
  await assert.rejects(github('/pulls/7', 'POST'), { message: 'GitHub answered 403 to POST /pulls/7' });
});

await test('the verdict comment is the one the bot wrote, not a person quoting it', async () => {
  const mine = commentFor(verdict, 'k');
  const calls = answer([{ body: [{ id: 1, body: mine, user: { login: 'someone' } }, bot(2, 'thanks'), bot(3, mine)] }]);
  assert.equal((await verdictComment())?.id, 3);
  assert.equal(calls[0]?.url, 'https://api.github.com/repos/me/repo/issues/7/comments?per_page=100&page=1');
});

await test('the verdict comment is looked for on the next page when a page is full', async () => {
  const full = Array.from({ length: 100 }, (_, index) => bot(index, 'chat'));
  const calls = answer([{ body: full }, { body: [bot(200, commentFor(verdict, 'k'))] }]);
  assert.equal((await verdictComment())?.id, 200);
  assert.match(calls[1]?.url ?? '', /page=2$/);
  answer([{ body: full }, { body: [] }]);
  assert.equal(await verdictComment(), null);
  const once = answer([{ body: full.slice(1) }]);
  assert.equal(await verdictComment(), null);
  assert.equal(once.length, 1);
});
