import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStore } from '../demo/app.ts';
import type { Fetcher } from './access.ts';
import { cacheShelf, remembering, storeShelf, type OpenCache } from './remember.ts';

const API = 'https://api.github.com/repos/acme/site';
const FILES = `${API}/pulls/7/files`;

interface Page { etag: string | null; body: string; size?: number }

function counting(pages: Record<string, Page>): { fetcher: Fetcher; asked: string[] } {
  const asked: string[] = [];
  const fetcher: Fetcher = async (url, init = {}) => {
    const { etag, body, size } = pages[url] ?? { etag: null, body: 'none' };
    const known = new Headers(init.headers).get('if-none-match');
    asked.push(`${init.method ?? 'GET'} ${known ?? 'new'}`);
    if (etag && known === etag) return new Response(null, { status: 304 });
    return new Response(body, { headers: { ...(etag && { etag }), ...(size && { 'content-length': String(size) }) } });
  };
  return { fetcher, asked };
}

function memoryCache(): OpenCache {
  const kept = new Map<string, { body: ArrayBuffer; headers: Headers }>();
  const cache = {
    match: async (key: string) => { const found = kept.get(key); return found && new Response(found.body, { headers: found.headers }); },
    put: async (key: string, answer: Response) => { kept.set(key, { body: await answer.arrayBuffer(), headers: answer.headers }); },
  };
  return async () => cache;
}

const textOf = async (answer: Promise<Response>): Promise<string> => (await answer).text();

await test('an unchanged answer is asked for with its etag, and read from the cache', async () => {
  const page = { etag: '"a"', body: 'first' };
  const { fetcher, asked } = counting({ [FILES]: page });
  const ask = remembering(fetcher, cacheShelf(memoryCache()));
  assert.equal(await textOf(ask(FILES)), 'first');
  assert.equal(await textOf(ask(FILES)), 'first');
  Object.assign(page, { etag: '"b"', body: 'second' });
  assert.equal(await textOf(ask(FILES)), 'second');
  assert.equal(await textOf(ask(FILES)), 'second');
  assert.deepEqual(asked, ['GET new', 'GET "a"', 'GET "a"', 'GET "b"']);
});

await test('whether a PR can merge, and everything that writes, is never remembered', async () => {
  const { fetcher, asked } = counting({ [`${API}/pulls/7`]: { etag: '"a"', body: 'pr' }, [FILES]: { etag: '"b"', body: 'files' } });
  const ask = remembering(fetcher, cacheShelf(memoryCache()));
  for (const url of [`${API}/pulls/7`, `${API}/pulls/7`]) await ask(url);
  for (const method of ['PUT', 'PUT']) await ask(FILES, { method });
  assert.deepEqual(asked, ['GET new', 'GET new', 'PUT new', 'PUT new']);
});

await test('the same address asked for as a file and as JSON are two answers', async () => {
  const { fetcher, asked } = counting({ [FILES]: { etag: '"a"', body: 'x' } });
  const ask = remembering(fetcher, cacheShelf(memoryCache()));
  await ask(FILES, { headers: { accept: 'application/json' } });
  await ask(FILES, { headers: { accept: 'application/raw' } });
  assert.deepEqual(asked, ['GET new', 'GET new']);
});

await test('an answer without an etag or over 25 MB is not kept, and a broken cache only costs a question', async () => {
  const { fetcher, asked } = counting({ [`${API}/plain`]: { etag: null, body: 'x' }, [`${API}/large`]: { etag: '"a"', body: 'x', size: 26 * 1024 * 1024 } });
  const ask = remembering(fetcher, cacheShelf(memoryCache()));
  for (const path of ['plain', 'plain', 'large', 'large']) await ask(`${API}/${path}`);
  assert.deepEqual(asked, ['GET new', 'GET new', 'GET new', 'GET new']);
  const broken = remembering(counting({ [FILES]: { etag: '"a"', body: 'x' } }).fetcher, { get: async () => { throw new Error('gone'); }, put: async () => { throw new Error('gone'); } });
  assert.equal(await textOf(broken(FILES)), 'x');
});

await test('one request makes 24 cache calls at most, because Cloudflare allows 50 calls outside', async () => {
  const urls = Array.from({ length: 20 }, (_, n) => `${API}/actions/runs/${n}/jobs`);
  const { fetcher, asked } = counting(Object.fromEntries(urls.map((url) => [url, { etag: '"a"', body: 'jobs' }])));
  let calls = 0;
  const open = memoryCache();
  const counted: OpenCache = async (name) => { calls += 1; return open(name); };
  for (let round = 0; round < 2; round += 1) {
    const ask = remembering(fetcher, cacheShelf(counted));
    await Promise.all(urls.map((url) => ask(url)));
  }
  assert.equal(calls, 48);
  assert.equal(asked.filter((ask) => ask === 'GET "a"').length, 4);
});

await test('a run hands what it used to the next one, and forgets the rest', async () => {
  const store = memoryStore();
  const { fetcher, asked } = counting({ [FILES]: { etag: '"a"', body: 'files' }, [`${API}/old`]: { etag: '"b"', body: 'old' } });
  const run = async (urls: string[]): Promise<void> => {
    const shelf = await storeShelf(store);
    const ask = remembering(fetcher, shelf);
    for (const url of urls) await ask(url);
    await shelf.save();
  };
  await run([FILES, `${API}/old`]);
  await run([FILES]);
  await run([FILES, `${API}/old`]);
  assert.deepEqual(asked, ['GET new', 'GET new', 'GET "a"', 'GET "a"', 'GET new']);
  await store.put('github-answers', 'not JSON');
  await run([FILES]);
  assert.equal(asked.at(-1), 'GET new');
});
