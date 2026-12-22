import { z } from 'zod';
import type { Fetcher } from '../server/access.ts';

const API = 'https://api.cloudflare.com/client/v4';

const envelope = z.object({ result: z.unknown().optional(), errors: z.array(z.object({ message: z.string() })).default([]) });

type Write = 'POST' | 'PUT' | 'DELETE';

interface Planned {
  method: Write;
  path: string;
  body: object | string | null;
  shown?: object | string;
}

export interface Cloudflare {
  account: string;
  read: (path: string) => Promise<unknown>;
  readText: (path: string) => Promise<string | null>;
  write: (planned: Planned) => Promise<unknown>;
}

interface Options {
  account: string | undefined;
  token: string | undefined;
  base?: string | undefined;
  dryRun: boolean;
  print: (line: string) => void;
  fetcher?: Fetcher;
}

async function failure(response: Response, what: string): Promise<Error> {
  const { data } = envelope.safeParse(await response.json().catch(() => null));
  const why = data?.errors.map(({ message }) => message).join(' ') ?? '';
  const hint = response.status === 401 || response.status === 403 ? ' Check the permissions of CLOUDFLARE_API_TOKEN.' : '';
  return new Error(`Cloudflare answered ${response.status} to ${what}. ${why}${hint}`.trim());
}

const written = (body: object | string | null | undefined): string => (body ? ` ${typeof body === 'string' ? body : JSON.stringify(body)}` : '');

export function cloudflare({ account, token, base = API, dryRun, print, fetcher = fetch }: Options): Cloudflare {
  const known = Boolean(account && token);
  if (!known && !dryRun) throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.');
  if (!known) print('No Cloudflare account given: this is the plan for an empty account.');
  const authorization = `Bearer ${token}`;
  const get = async (path: string): Promise<Response | null> => {
    if (!known) return null;
    const response = await fetcher(base + path, { headers: { authorization } });
    if (response.status === 404) return null;
    if (!response.ok) throw await failure(response, `GET ${path}`);
    return response;
  };
  return {
    account: account || 'ACCOUNT',
    read: async (path) => {
      const response = await get(path);
      return response ? envelope.parse(await response.json()).result : null;
    },
    readText: async (path) => (await get(path))?.text() ?? null,
    write: async ({ method, path, body, shown = body ?? '' }) => {
      print(`${dryRun ? 'Would send' : 'Sent'} ${method} ${path}${written(shown)}`);
      if (dryRun) return null;
      const type = typeof body === 'string' ? 'text/plain' : 'application/json';
      const response = await fetcher(base + path, { method, headers: { authorization, 'content-type': type }, body: typeof body === 'string' ? body : body && JSON.stringify(body) });
      if (!response.ok) throw await failure(response, `${method} ${path}`);
      return envelope.parse(await response.json()).result;
    },
  };
}
