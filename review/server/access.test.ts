import { test } from 'node:test';
import assert from 'node:assert/strict';
import { certSource, emailList, issuer, reviewer, type Fetcher } from './access.ts';
import { gate } from './gate.ts';

const TEAM = 'acme';
const AUD = 'aud-123';
const EMAIL = 'ada@example.com';
const SITE = 'https://review.example.com';

const RSA = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const keys = await crypto.subtle.generateKey(RSA, true, ['sign', 'verify']);
const published = { keys: [{ ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1' }] };

const part = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');

async function jwt(claims: object, kid = 'k1'): Promise<string> {
  const unsigned = `${part({ alg: 'RS256', kid })}.${part(claims)}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(unsigned));
  return `${unsigned}.${Buffer.from(signature).toString('base64url')}`;
}

const good = { aud: [AUD], email: EMAIL, iss: issuer(TEAM), exp: Date.now() / 1000 + 60 };
const certsFetch: Fetcher = async () => Response.json(published);
const certOf = certSource(TEAM, certsFetch);
const login = { team: TEAM, aud: AUD, emails: [EMAIL], certOf };

await test('a valid token of a listed reviewer passes, in any case', async () => {
  assert.equal(await reviewer(await jwt(good), login), EMAIL);
  const emails = emailList(' Ada@example.com , second@example.com,');
  assert.deepEqual(emails, [EMAIL, 'second@example.com']);
  assert.equal(await reviewer(await jwt({ ...good, email: 'Second@example.com' }), { ...login, emails }), 'Second@example.com');
  assert.deepEqual(emailList(undefined), []);
});

await test('a wrong audience, address, expiry, issuer, key, signature or shape is refused', async () => {
  const valid = await jwt(good);
  const refused = [
    await jwt({ ...good, aud: ['other'] }),
    await jwt({ ...good, email: 'someone@example.com' }),
    await jwt({ ...good, exp: Date.now() / 1000 - 1 }),
    await jwt({ ...good, iss: issuer('evil') }),
    await jwt(good, 'unknown-kid'),
    valid.replace(/\.[^.]+$/, '.AAAA'),
    valid.replace(/^([^.]+)\.[^.]+/, `$1.${part({ ...good, email: 'second@example.com' })}`),
    `${valid}.extra`,
    'not-a-token',
    null,
  ];
  for (const token of refused) assert.equal(await reviewer(token, login), null);
  assert.equal(await reviewer(valid, { ...login, aud: '' }), null);
  assert.equal(await reviewer(valid, { ...login, emails: [] }), null);
});

await test('certificates are kept for a while, and read again for an unknown key', async () => {
  let reads = 0;
  let now = 0;
  const source = certSource(TEAM, async (url) => {
    assert.equal(url, 'https://acme.cloudflareaccess.com/cdn-cgi/access/certs');
    reads += 1;
    return Response.json(published);
  }, () => now);
  await source('k1');
  await source('k1');
  assert.equal(reads, 1);
  assert.equal(await source('k2'), undefined);
  assert.equal(reads, 2);
  now = 11 * 60 * 1000;
  await source('k1');
  assert.equal(reads, 3);
});

const options = { team: TEAM, aud: AUD, emails: EMAIL, certOf };
const req = (path: string, init?: RequestInit): Request => new Request(SITE + path, init);
const statusOf = async (request: Request, extra: object = {}): Promise<number | null> => (await gate(request, { ...options, ...extra }))?.status ?? null;

await test('only the icons open without a login', async () => {
  const headers = { 'cf-access-jwt-assertion': await jwt(good) };
  assert.equal(await statusOf(req('/icons/icon-192.png')), null);
  assert.equal(await statusOf(req('/icons/icon-192.png', { method: 'POST' })), 403);
  assert.equal(await statusOf(req('/icons/../api/prs')), 403);
  assert.equal(await statusOf(req('/')), 403);
  assert.equal(await statusOf(req('/', { headers })), null);
});

await test('a write from another site is refused, even with a valid login', async () => {
  const token = { 'cf-access-jwt-assertion': await jwt(good) };
  const post = (headers: Record<string, string>): Request => req('/api/prs/1', { method: 'POST', headers: { ...token, ...headers } });
  assert.equal(await statusOf(post({ origin: 'https://evil.example' })), 403);
  assert.equal(await statusOf(post({})), 403);
  assert.equal(await statusOf(post({ origin: SITE })), null);
});

await test('nobody gets in before setup, or when the certificates cannot be read', async () => {
  assert.equal(await statusOf(req('/'), { emails: '' }), 503);
  assert.equal(await statusOf(req('/'), { aud: '' }), 503);
  const offline = certSource(TEAM, async () => { throw new Error('offline'); });
  assert.equal(await statusOf(req('/', { headers: { 'cf-access-jwt-assertion': await jwt(good) } }), { certOf: offline }), 403);
});
