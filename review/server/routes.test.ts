import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { appOn, memoryStore } from '../demo/app.ts';
import { fakeGitHub, fakePr } from '../demo/github.ts';
import { passing } from '../demo/results.ts';
import { card, listing } from '../shared/card.ts';
import type { App } from './feed.ts';
import { handle } from './routes.ts';
import worker, { type Env } from './worker.ts';

const SITE = 'https://review.example.com';
const BUILD = 'build-1';
const pr = fakePr({ number: 7, results: passing() });
const outcome = z.object({ ok: z.boolean(), message: z.string() });

async function ask(app: App, path: string, body?: unknown): Promise<Response> {
  const request = new Request(SITE + path, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) });
  const response = await handle(request, app, BUILD);
  assert.ok(response, `${path} is not a route`);
  return response;
}

const fresh = (settings: object = {}): App => appOn(fakeGitHub({ prs: [{ ...pr }] }), settings);

await test('the list names the PRs and the build; each card is its own request', async () => {
  const listed = listing.parse(await (await ask(fresh(), '/api/prs')).json());
  assert.deepEqual(listed, { build: BUILD, prs: [{ repo: 'acme/site', number: 7 }] });
  assert.equal(card.parse(await (await ask(fresh(), '/api/prs/7?repo=acme%2Fsite')).json()).state, 'ready');
  assert.equal((await ask(fresh(), '/api/prs/7?repo=other%2Fsite')).status, 404);
  assert.equal((await ask(fresh(), '/api/prs/7')).status, 404);
});

await test('a merge or a send back needs a repo, a commit and a known action', async () => {
  const target = { repo: pr.repo, sha: pr.sha };
  for (const bad of [{}, 'x', { ...target }, { ...target, action: 'close' }, { ...target, action: 'merge' }, { action: 'merge', repo: pr.repo }, { ...target, action: 'sendback' }]) {
    assert.equal((await ask(fresh(), '/api/prs/7', bad)).status, 400);
  }
  const { seen } = card.parse(await (await ask(fresh(), '/api/prs/7?repo=acme/site')).json());
  assert.deepEqual(outcome.parse(await (await ask(fresh(), '/api/prs/7', { ...target, action: 'merge', base: 'main', seen })).json()), { ok: true, message: 'Merged #7.' });
  assert.equal((await ask(fresh(), '/api/prs/7', { ...target, sha: 'older', action: 'merge', base: 'main', seen })).status, 409);
  assert.equal((await ask(fresh(), '/api/prs/7', { ...target, action: 'sendback', reason: 'x' })).status, 200);
});

await test('notifications say when they are not set up, and store a phone once they are', async () => {
  assert.equal((await ask(fresh(), '/api/push')).status, 503);
  const app = { ...fresh(), store: memoryStore(new Map([['vapid:public', 'k']])) };
  assert.deepEqual(await (await ask(app, '/api/push')).json(), { key: 'k' });
  assert.equal((await ask(app, '/api/push', { endpoint: 'https://push.example/1' })).status, 200);
  assert.equal((await ask(app, '/api/push', { endpoint: 'javascript:1' })).status, 400);
});

await test('GitHub being away is an error message, and other pages are left to the files', async () => {
  const away = appOn({ ...fakeGitHub({ prs: [] }), fetcher: async () => { throw new TypeError('offline'); } });
  const response = await ask(away, '/api/prs');
  assert.equal(response.status, 502);
  assert.match(outcome.parse(await response.json()).message, /GitHub answered 504/);
  assert.equal((await ask(fresh(), '/api/nothing')).status, 404);
  assert.equal(await handle(new Request(`${SITE}/style.css`), fresh(), BUILD), null);
});

await test('the worker lets nobody past without a login, and locks down what it serves', async () => {
  const env: Env = {
    ASSETS: { fetch: async () => new Response('file', { headers: { 'content-type': 'image/png' } }) },
    STORE: memoryStore(),
    SETTINGS: JSON.stringify({ show: { owner: 'acme' }, cloudflareProject: 'acme-doubletake', accessTeam: 'acme' }),
    BUILD,
    ACCESS_AUD: 'aud',
    REVIEWER_EMAILS: 'ada@example.com',
  };
  for (const path of ['/', '/api/prs', '/clips/acme/site/pr-7/abcdef0/1.webm']) assert.equal((await worker.fetch(new Request(SITE + path), env)).status, 403, path);
  assert.equal((await worker.fetch(new Request(SITE), { ...env, ACCESS_AUD: '' })).status, 503);
  const icon = await worker.fetch(new Request(`${SITE}/icons/icon-192.png`), env);
  assert.equal(await icon.text(), 'file');
  assert.match(icon.headers.get('content-security-policy') ?? '', /default-src 'none'.*script-src 'self';/);
  assert.equal(icon.headers.get('x-content-type-options'), 'nosniff');
});
