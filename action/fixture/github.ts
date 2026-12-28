import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { TestContext } from 'node:test';

interface FakeComment {
  id: number;
  body: string;
  locked?: boolean;
}

interface FakeGitHub {
  api: string;
  comments: FakeComment[];
  pull: { body: string | null };
  closed: Map<string, string>;
  tokens: Set<string | undefined>;
  outage: { answers: number };
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  let text = '';
  for await (const chunk of request) text += String(chunk);
  const parsed: unknown = JSON.parse(text);
  return typeof parsed === 'object' && parsed !== null && 'body' in parsed ? String(parsed.body) : '';
}

export async function fakeGitHub(t: TestContext, comments: FakeComment[] = []): Promise<FakeGitHub> {
  const pull: FakeGitHub['pull'] = { body: null };
  const closed: FakeGitHub['closed'] = new Map();
  const tokens = new Set<string | undefined>();
  const outage = { answers: 0 };
  const answer = async (request: IncomingMessage): Promise<[number, unknown]> => {
    if (outage.answers > 0) {
      outage.answers -= 1;
      return [503, { message: 'No server is currently available' }];
    }
    const url = new URL(request.url ?? '/', 'http://localhost');
    tokens.add(request.headers.authorization);
    if (url.pathname === '/repos/me/app/pulls/7') return [200, pull];
    const closedAt = closed.get(url.pathname.replace('/repos/me/app/pulls/', ''));
    if (closedAt) return [200, { closed_at: closedAt }];
    if (url.pathname === '/repos/me/app/issues/7/comments') {
      const start = (Number(url.searchParams.get('page')) - 1) * 100;
      if (request.method === 'GET') return [200, comments.slice(start, start + 100)];
      comments.push({ id: comments.length + 1, body: await bodyOf(request) });
      return [201, {}];
    }
    const comment = comments.find(({ id }) => url.pathname === `/repos/me/app/issues/comments/${id}`);
    if (!comment || comment.locked || request.method !== 'PATCH') return [403, { message: 'Forbidden' }];
    comment.body = await bodyOf(request);
    return [200, {}];
  };
  const server = createServer((request, response) => {
    void answer(request).then(([status, body]) => response.writeHead(status).end(JSON.stringify(body)));
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address !== null && typeof address === 'object');
  return { api: `http://127.0.0.1:${address.port}`, comments, pull, closed, tokens, outage };
}
