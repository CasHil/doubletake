import { z } from 'zod';
import type { Fetcher } from './access.ts';
import type { Store } from './feed.ts';

const ALWAYS_FRESH = /\/pulls\/\d+$/;
const CACHE = 'github-answers';
const CACHE_CALLS = 24;
const WEEK_S = 7 * 24 * 60 * 60;
const KEY = 'github-answers';
const LARGEST_BYTES = 25 * 1024 * 1024;
const LONGEST = 200_000;
const MOST = 15_000_000;

export interface Shelf {
  get: (key: string) => Promise<Response | undefined>;
  put: (key: string, answer: Response) => Promise<void>;
}

function keyOf(url: string, init: RequestInit): string {
  const key = new URL(url);
  key.searchParams.set('accept', new Headers(init.headers).get('accept') ?? '');
  return key.href;
}

const worthKeeping = ({ status, headers }: Response): boolean => status === 200 && headers.has('etag') && Number(headers.get('content-length')) <= LARGEST_BYTES;

export function remembering(fetcher: Fetcher, shelf: Shelf): Fetcher {
  return async (url, init = {}) => {
    if ((init.method ?? 'GET') !== 'GET' || ALWAYS_FRESH.test(url)) return fetcher(url, init);
    const key = keyOf(url, init);
    const old = await shelf.get(key).catch(() => undefined);
    const headers = new Headers(init.headers);
    const known = old?.headers.get('etag');
    if (known) headers.set('if-none-match', known);
    const answer = await fetcher(url, { ...init, headers });
    if (old && answer.status === 304) return new Response(old.body, { headers: old.headers });
    if (worthKeeping(answer)) await shelf.put(key, answer.clone()).catch(() => undefined);
    return answer;
  };
}

function toKeep(answer: Response): Response {
  const headers = new Headers({ 'cache-control': `max-age=${WEEK_S}` });
  for (const name of ['etag', 'content-type']) {
    const value = answer.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(answer.body, { headers });
}

interface Cached {
  match: Shelf['get'];
  put: Shelf['put'];
}

export type OpenCache = (name: string) => Promise<Cached>;

export function cacheShelf(open: OpenCache): Shelf {
  let left = CACHE_CALLS;
  const inCache = async <T>(work: (cache: Cached) => Promise<T>): Promise<T | undefined> => {
    left -= 1;
    return left < 0 ? undefined : work(await open(CACHE));
  };
  return {
    get: (key) => inCache((cache) => cache.match(key)),
    put: async (key, answer) => { await inCache((cache) => cache.put(key, toKeep(answer))); },
  };
}

const saved = z.record(z.string(), z.object({ etag: z.string(), body: z.string() }));
type Saved = z.infer<typeof saved>;

function parsed(text: string | null): Saved {
  try {
    return saved.parse(JSON.parse(text ?? '{}'));
  } catch {
    return {};
  }
}

export async function storeShelf(store: Store): Promise<Shelf & { save: () => Promise<void> }> {
  const before = parsed(await store.get(KEY).catch(() => null));
  const used: Saved = {};
  let size = 0;
  const keep = (key: string, kept: Saved[string]): void => {
    size += kept.body.length - (used[key]?.body.length ?? 0);
    used[key] = kept;
  };
  return {
    get: async (key) => {
      const kept = used[key] ?? before[key];
      if (!kept) return undefined;
      keep(key, kept);
      return new Response(kept.body, { headers: { etag: kept.etag } });
    },
    put: async (key, answer) => {
      const [etag, body] = [answer.headers.get('etag'), await answer.text()];
      if (etag && body.length <= LONGEST && size + body.length <= MOST) keep(key, { etag, body });
    },
    save: () => store.put(KEY, JSON.stringify(used)),
  };
}
