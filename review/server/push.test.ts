import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn, memoryStore } from '../demo/app.ts';
import { fakeGitHub, fakePr } from '../demo/github.ts';
import { showsNew } from '../demo/results.ts';
import type { Card } from '../shared/card.ts';
import { cardFor } from './feed.ts';
import { announce, loadVapidKeys, newVapidKeys, subscribe, VAPID_PRIVATE, VAPID_PUBLIC, vapidHeaders } from './push.ts';

const target = { repo: 'acme/site', number: 7 };
const found = await cardFor(appOn(fakeGitHub({ prs: [fakePr({ ...target, results: showsNew() })] })), target);
assert.ok(found);
const ready: Card = found;
const CONTACT = 'https://review.example.com';

await test('the VAPID header is an ES256 token the public key verifies', async () => {
  const keys = await newVapidKeys();
  const headers = await vapidHeaders('https://push.example/send/abc', { keys, contact: CONTACT, now: 1_000_000 });
  const [, token = '', k = ''] = /^vapid t=(\S+), k=(\S+)$/.exec(headers['authorization'] ?? '') ?? [];
  const [head, payload = '', signature = ''] = token.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(payload, 'base64url').toString()), { aud: 'https://push.example', exp: 1000 + 43_200, sub: CONTACT });
  const key = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(signature, 'base64url'), new TextEncoder().encode(`${head}.${payload}`)));
});

await test('the keys load only when both halves are stored', async () => {
  const keys = await newVapidKeys();
  const both = new Map([[VAPID_PUBLIC, keys.publicKey], [VAPID_PRIVATE, JSON.stringify(keys.privateJwk)]]);
  assert.equal((await loadVapidKeys(memoryStore(both))).publicKey, keys.publicKey);
  both.delete(VAPID_PRIVATE);
  await assert.rejects(loadVapidKeys(memoryStore(both)), /run the setup first/);
});

await test('only https subscriptions are stored, each once', async () => {
  const data = new Map<string, string>();
  const store = memoryStore(data);
  assert.equal(await subscribe(store, { endpoint: 'https://push.example/1', keys: {} }), true);
  assert.equal(await subscribe(store, { endpoint: 'https://push.example/1' }), true);
  for (const bad of [{ endpoint: 'http://push.example/1' }, { endpoint: 'nope' }, null]) assert.equal(await subscribe(store, bad), false);
  assert.equal(data.size, 1);
  assert.match([...data.keys()][0] ?? '', /^sub:[\w-]{43}$/);
});

const phones = () => new Map(['a', 'b'].map((name) => [`sub:${name}`, JSON.stringify({ endpoint: `https://push.example/${name}` })]));

const oneGone = async (endpoint: string): Promise<number> => (endpoint.endsWith('/b') ? 410 : 201);

await test('each ready commit is announced once, and phones that unsubscribed are dropped', async () => {
  const data = phones();
  const store = memoryStore(data);
  const waiting: Card = { ...ready, number: 8, place: 'checking' };
  assert.deepEqual(await announce({ cards: [ready, waiting] }, store, oneGone), { fresh: 1, sent: 1, retry: false });
  assert.equal(data.has('sub:b'), false);
  assert.equal((await announce({ cards: [ready] }, store, oneGone)).fresh, 0);
  assert.equal((await announce({ cards: [{ ...ready, sha: 'new' }] }, store, oneGone)).sent, 1);
});

await test('a pull request that came back after your approval is announced again, once', async () => {
  const store = memoryStore(phones());
  const back: Card = { ...ready, cameBack: true };
  for (const [one, fresh] of [[ready, 1], [back, 1], [back, 0], [{ ...back, seen: 'refused again' }, 1]] as const) assert.equal((await announce({ cards: [one] }, store, async () => 201)).fresh, fresh);
});

await test('a pull request that did not load is not announced a second time', async () => {
  const store = memoryStore(phones());
  const other: Card = { ...ready, number: 8 };
  await announce({ cards: [ready] }, store, async () => 201);
  assert.equal((await announce({ cards: [other], missing: [target] }, store, async () => 201)).fresh, 1);
  assert.equal((await announce({ cards: [ready, other] }, store, async () => 201)).fresh, 0);
});

await test('a PR that is not for you is never announced', async () => {
  assert.equal((await announce({ cards: [{ ...ready, place: 'hidden' }] }, memoryStore(phones()), async () => 201)).fresh, 0);
});

await test('a failed send is tried again on the next run', async () => {
  const store = memoryStore(phones());
  for (const failing of [async () => 500, async () => 429, async () => { throw new Error('offline'); }]) {
    assert.deepEqual(await announce({ cards: [ready] }, store, failing), { fresh: 1, sent: 0, retry: true });
  }
  assert.deepEqual(await announce({ cards: [ready] }, store, async () => 201), { fresh: 1, sent: 2, retry: false });
});
