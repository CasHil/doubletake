import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStore } from '../demo/app.ts';
import type { Fetcher } from './access.ts';
import { cacheStore, remembering, storeShelf } from './remember.ts';

const API = 'https://api.github.com/repos/acme/site';
const FILES = `${API}/pulls/7/files`;

interface Page { etag: string | null; body: string }

function counting(pages: Record<string, Page>): { fetcher: Fetcher; asked: string[] } {
  const asked: string[] = [];
  const fetcher: Fetcher = async (url, init = {}) => {
    const { etag, body } = pages[url] ?? { etag: null, body: 'none' };
    const known = new Headers(init.headers).get('if-none-match');
    asked.push(`${init.method ?? 'GET'} ${known ?? 'new'}`);
    if (etag && known === etag) return new Response(null, { status: 304 });
    return new Response(body, { headers: { ...(etag && { etag }) } });
  };
  return { fetcher, asked };
}

function memoryCache(): { open: Parameters<typeof cacheStore>[0]; calls: string[] } {
  const kept = new Map<string, string>();
  const calls: string[] = [];
  const cache = {
    match: async (key: string) => { calls.push(`match ${key}`); const found = kept.get(key); return found === undefined ? undefined : new Response(found); },
    put: async (key: string, answer: Response) => { calls.push(`put ${key}`); kept.set(key, await answer.text()); },
  };
  return { open: async () => cache, calls };
}

const textOf = async (answer: Promise<Response>): Promise<string> => (await answer).text();

await test('an unchanged answer is asked for with its etag, and read from what was kept', async () => {
  const page = { etag: '"a"', body: 'first' };
  const { fetcher, asked } = counting({ [FILES]: page });
  const ask = remembering(fetcher, await storeShelf(memoryStore()));
  assert.equal(await textOf(ask(FILES)), 'first');
  assert.equal(await textOf(ask(FILES)), 'first');
  Object.assign(page, { etag: '"b"', body: 'second' });
  assert.equal(await textOf(ask(FILES)), 'second');
  assert.equal(await textOf(ask(FILES)), 'second');
  assert.deepEqual(asked, ['GET new', 'GET "a"', 'GET "a"', 'GET "b"']);
});

await test('whether a PR can merge, and everything that writes, is never remembered', async () => {
  const { fetcher, asked } = counting({ [`${API}/pulls/7`]: { etag: '"a"', body: 'pr' }, [FILES]: { etag: '"b"', body: 'files' } });
  const ask = remembering(fetcher, await storeShelf(memoryStore()));
  for (const url of [`${API}/pulls/7`, `${API}/pulls/7`]) await ask(url);
  for (const method of ['PUT', 'PUT']) await ask(FILES, { method });
  assert.deepEqual(asked, ['GET new', 'GET new', 'PUT new', 'PUT new']);
});

await test('the same address asked for as a file and as JSON are two answers', async () => {
  const { fetcher, asked } = counting({ [FILES]: { etag: '"a"', body: 'x' } });
  const ask = remembering(fetcher, await storeShelf(memoryStore()));
  await ask(FILES, { headers: { accept: 'application/json' } });
  await ask(FILES, { headers: { accept: 'application/raw' } });
  assert.deepEqual(asked, ['GET new', 'GET new']);
});

await test('an answer without an etag or over 200,000 characters is not kept, and a broken cache only costs a question', async () => {
  const { fetcher, asked } = counting({ [`${API}/plain`]: { etag: null, body: 'x' }, [`${API}/large`]: { etag: '"a"', body: 'x'.repeat(200_001) } });
  const ask = remembering(fetcher, await storeShelf(memoryStore()));
  for (const path of ['plain', 'plain', 'large', 'large']) await ask(`${API}/${path}`);
  assert.deepEqual(asked, ['GET new', 'GET new', 'GET new', 'GET new']);
  const broken = remembering(counting({ [FILES]: { etag: '"a"', body: 'x' } }).fetcher, { get: async () => { throw new Error('gone'); }, put: async () => { throw new Error('gone'); } });
  assert.equal(await textOf(broken(FILES)), 'x');
});

await test('the app looks in the cache once and writes once per card, however many questions the card takes', async () => {
  const urls = Array.from({ length: 40 }, (_, n) => `${API}/actions/runs/${n}/jobs`);
  const { fetcher, asked } = counting(Object.fromEntries(urls.map((url) => [url, { etag: '"a"', body: 'jobs' }])));
  const { open, calls } = memoryCache();
  const load = async (card: string): Promise<void> => {
    const shelf = await storeShelf(cacheStore(open, new URL(card)));
    const ask = remembering(fetcher, shelf);
    await Promise.all(urls.map((url) => ask(url)));
    await shelf.save();
  };
  for (const number of [1, 1, 2]) await load(`https://review.example.com/api/prs/${number}?repo=acme/site`);
  const first = 'https://github-answers.invalid/api/prs/1?repo=acme/site';
  assert.deepEqual(calls.slice(0, 4), [`match ${first}`, `put ${first}`, `match ${first}`, `put ${first}`]);
  assert.equal(calls.length, 6);
  assert.deepEqual([40, 40, 40].map((size, n) => asked.slice(n * size, (n + 1) * size).filter((ask) => ask === 'GET "a"').length), [0, 40, 0]);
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
