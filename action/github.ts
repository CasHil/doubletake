import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { MARKER } from './comment.ts';

const PER_PAGE = 100;
const TIMEOUT_MS = 10_000;
const NOT_OURS = [403, 404];
const RETRY_AFTER_MS = [1000, 5000, 15_000];

const pull = z.object({ body: z.string().nullable() });
const closing = z.object({ closed_at: z.coerce.date().nullable() });
const comments = z.array(z.object({ id: z.number(), body: z.string().nullish() }));

export interface PullRequest {
  api: string;
  token: string;
  repo: string;
  pr: number;
}

const send = ({ api, token, repo }: PullRequest, method: string, path: string, body?: string): Promise<Response> =>
  fetch(`${api}/repos/${repo}/${path}`, {
    method,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'user-agent': 'doubletake',
      'x-github-api-version': '2022-11-28',
    },
    ...(body === undefined ? {} : { body: JSON.stringify({ body }) }),
  });

async function call(target: PullRequest, method: string, path: string, body?: string): Promise<Response> {
  for (const wait of method === 'POST' ? [] : RETRY_AFTER_MS) {
    const response = await send(target, method, path, body);
    if (response.status < 500) return response;
    await sleep(wait);
  }
  return send(target, method, path, body);
}

async function checked(response: Response, action: string): Promise<Response> {
  if (response.ok) return response;
  throw new Error(`GitHub refused to ${action} (${response.status}): ${(await response.text()).slice(0, 300)}`);
}

export async function readDescription(target: PullRequest): Promise<string> {
  const response = await checked(await call(target, 'GET', `pulls/${target.pr}`), 'show the pull request');
  return pull.parse(await response.json()).body ?? '';
}

export async function closedAt(target: PullRequest): Promise<Date | null> {
  const response = await checked(await call(target, 'GET', `pulls/${target.pr}`), 'say when a pull request closed');
  return closing.parse(await response.json()).closed_at;
}

async function ourComments(target: PullRequest): Promise<number[]> {
  const ids: number[] = [];
  for (let page = 1; ; page += 1) {
    const response = await call(target, 'GET', `issues/${target.pr}/comments?per_page=${PER_PAGE}&page=${page}`);
    const list = comments.parse(await (await checked(response, 'list the comments')).json());
    ids.push(...list.filter(({ body }) => body?.startsWith(MARKER)).map(({ id }) => id));
    if (list.length < PER_PAGE) return ids;
  }
}

export async function postComment(target: PullRequest, body: string): Promise<void> {
  for (const id of await ourComments(target)) {
    const response = await call(target, 'PATCH', `issues/comments/${id}`, body);
    if (NOT_OURS.includes(response.status)) continue;
    await checked(response, 'update the comment');
    return;
  }
  await checked(await call(target, 'POST', `issues/${target.pr}/comments`, body), 'post the comment');
}
