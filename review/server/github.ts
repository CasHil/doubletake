import { z } from 'zod';
import type { Fetcher } from './access.ts';

const API = 'https://api.github.com';
const TIMEOUT_MS = 8000;

const message = z.object({ message: z.string() });

export interface Answer {
  ok: boolean;
  status: number;
  data: unknown;
  needs: string | null;
}

export interface GitHub {
  call: (path: string, init?: { method: string; body?: object }) => Promise<Answer>;
  file: (repo: string, path: string, ref: string) => Promise<Response>;
}

export interface Target {
  repo: string;
  number: number;
}

export interface Outcome {
  ok: boolean;
  message: string;
  stale?: true;
  refused?: { why: string; url: string };
}

const unreachable = (): Response => new Response(null, { status: 504 });

export function github(token: string, fetcher: Fetcher): GitHub {
  const headers = { authorization: `Bearer ${token}`, 'user-agent': 'doubletake', 'x-github-api-version': '2022-11-28' };
  const send = (path: string, accept: string, init: RequestInit = {}): Promise<Response> =>
    fetcher(API + path, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), headers: { ...headers, accept } }).catch(unreachable);
  return {
    call: async (path, { method, body } = { method: 'GET' }) => {
      const response = await send(path, 'application/vnd.github+json', { method, ...(body && { body: JSON.stringify(body) }) });
      const data: unknown = response.status === 204 ? null : await response.json().catch(() => null);
      return { ok: response.ok, status: response.status, data, needs: response.headers.get('x-accepted-github-permissions') };
    },
    file: (repo, path, ref) => send(`/repos/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`, 'application/vnd.github.raw+json'),
  };
}

export const refusalText = ({ status, data }: Pick<Answer, 'status' | 'data'>): string => message.safeParse(data).data?.message ?? `GitHub answered ${status}.`;

export function refusal(repo: string, { status, data, needs }: Answer): Outcome {
  if (status !== 403) return { ok: false, message: refusalText({ status, data }) };
  const wanted = needs ? ` It needs ${needs.replaceAll(',', ', ')}.` : '';
  return { ok: false, message: `The GitHub token may not write to ${repo}.${wanted}` };
}
