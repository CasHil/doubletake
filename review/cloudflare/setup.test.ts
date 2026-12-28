import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSettings } from '../settings.ts';
import { loadVapidKeys } from '../server/push.ts';
import { cloudflare } from './api.ts';
import { fakeCloudflare, type FakeCloudflare } from './fake.ts';
import { remoteStore } from './kv.ts';
import { setUp } from './setup.ts';

const EMAILS = 'ada@example.com, grace@example.com';
const PROJECT = 'acme-doubletake';

function runOn(fake: FakeCloudflare | null, { hostname = 'review.example.com', dryRun = false, emails = EMAILS, token = 'cf-token' }: { hostname?: string | null; dryRun?: boolean; emails?: string; token?: string } = {}) {
  const lines: string[] = [];
  const print = (line: string): void => { lines.push(line); };
  const settings = parseSettings(JSON.stringify({ show: { owner: 'acme' }, cloudflareProject: PROJECT, accessTeam: 'acme', hostname }));
  const api = cloudflare({ account: fake ? 'acc' : undefined, token: fake ? token : undefined, base: fake?.base, dryRun, print });
  return { api, lines, done: () => setUp({ api, settings, emails, print }) };
}

const writesIn = (calls: string[]): string[] => calls.filter((call) => !call.startsWith('GET'));

await test('an empty account gets the project, hostname, login, icons and store', async () => {
  const fake = await fakeCloudflare();
  const { api, done } = runOn(fake);
  assert.deepEqual(await done(), { aud: 'aud-of-Doubletake', storeId: 'id-1', host: 'review.example.com' });
  assert.deepEqual(writesIn(fake.calls), [
    'POST /accounts/acc/pages/projects',
    `POST /accounts/acc/pages/projects/${PROJECT}/domains`,
    'POST /zones/z1/dns_records',
    'POST /accounts/acc/access/apps',
    'POST /accounts/acc/access/apps',
    'POST /accounts/acc/storage/kv/namespaces',
    'PUT /accounts/acc/storage/kv/namespaces/id-1/values/vapid:private',
    'PUT /accounts/acc/storage/kv/namespaces/id-1/values/vapid:public',
  ]);
  const login = fake.bodies.find((body) => body['name'] === 'Doubletake');
  assert.deepEqual(login?.['self_hosted_domains'], ['review.example.com', `${PROJECT}.pages.dev`, `*.${PROJECT}.pages.dev`]);
  assert.deepEqual(login?.['policies'], [{ name: 'Reviewers', decision: 'allow', include: [{ email: { email: 'ada@example.com' } }, { email: { email: 'grace@example.com' } }] }]);
  await loadVapidKeys(remoteStore(api, 'id-1'));
  fake.server.close();
});

await test('a second run changes nothing but the login, and keeps the keys of subscribed phones', async () => {
  const fake = await fakeCloudflare();
  const first = await runOn(fake).done();
  const key = fake.values.get('vapid:public');
  fake.calls.length = 0;
  assert.deepEqual(await runOn(fake).done(), first);
  assert.deepEqual(writesIn(fake.calls), ['PUT /accounts/acc/access/apps/id-1', 'PUT /accounts/acc/access/apps/id-2']);
  assert.equal(fake.values.get('vapid:public'), key);
  fake.server.close();
});

await test('adding a hostname later updates the same login', async () => {
  const fake = await fakeCloudflare();
  assert.equal((await runOn(fake, { hostname: null }).done()).host, `${PROJECT}.pages.dev`);
  fake.calls.length = 0;
  await runOn(fake).done();
  assert.ok(!writesIn(fake.calls).includes('POST /accounts/acc/access/apps'));
  fake.server.close();
});

await test('another hostname moves the login along, and takes it and the subscribed phones off the old one', async () => {
  const fake = await fakeCloudflare();
  const { aud } = await runOn(fake).done();
  fake.values.set('sub:phone', '{}');
  await runOn(fake).done();
  assert.ok(fake.values.has('sub:phone'));
  fake.calls.length = 0;
  assert.equal((await runOn(fake, { hostname: 'app.example.com' }).done()).aud, aud);
  assert.deepEqual(writesIn(fake.calls).filter((call) => call.includes('/access/')), ['PUT /accounts/acc/access/apps/id-1', 'PUT /accounts/acc/access/apps/id-2']);
  const [login, icons] = fake.bodies.slice(-2);
  assert.deepEqual(login?.['self_hosted_domains'], ['app.example.com', `${PROJECT}.pages.dev`, `*.${PROJECT}.pages.dev`]);
  assert.deepEqual(icons?.['self_hosted_domains'], ['app.example.com/icons', `${PROJECT}.pages.dev/icons`]);
  assert.ok(!fake.values.has('sub:phone'));
  assert.ok(fake.calls.includes(`DELETE /accounts/acc/pages/projects/${PROJECT}/domains/review.example.com`));
  assert.deepEqual(fake.records.map(({ name }) => name), ['app.example.com']);
  fake.server.close();
});

await test('without a hostname the old address is free again before the login leaves it', async () => {
  const fake = await fakeCloudflare();
  const { aud } = await runOn(fake).done();
  fake.values.set('sub:phone', '{}');
  fake.calls.length = 0;
  assert.equal((await runOn(fake, { hostname: null }).done()).aud, aud);
  assert.deepEqual(writesIn(fake.calls).slice(0, 4), [
    `DELETE /accounts/acc/pages/projects/${PROJECT}/domains/review.example.com`,
    'DELETE /zones/z1/dns_records/id-1',
    'PUT /accounts/acc/access/apps/id-1',
    'PUT /accounts/acc/access/apps/id-2',
  ]);
  assert.deepEqual(fake.bodies.at(-2)?.['self_hosted_domains'], [`${PROJECT}.pages.dev`, `*.${PROJECT}.pages.dev`]);
  assert.ok(!fake.values.has('sub:phone'));
  fake.server.close();
});

await test('the login of the address in the settings goes before an older login that shares an address', async () => {
  const fake = await fakeCloudflare();
  const headers = { authorization: 'Bearer cf-token' };
  const older = { name: 'Doubletake', domain: 'old.example.com', self_hosted_domains: ['old.example.com', `${PROJECT}.pages.dev`] };
  const current = { name: 'Doubletake', domain: 'review.example.com', self_hosted_domains: ['review.example.com', `${PROJECT}.pages.dev`] };
  for (const body of [older, current]) await fetch(`${fake.base}/accounts/acc/access/apps`, { method: 'POST', headers, body: JSON.stringify(body) });
  fake.values.set('sub:phone', '{}');
  fake.calls.length = 0;
  await runOn(fake).done();
  assert.ok(fake.calls.includes('PUT /accounts/acc/access/apps/id-2'));
  assert.deepEqual(fake.calls.filter((call) => call.startsWith('DELETE') || call === 'PUT /accounts/acc/access/apps/id-1'), []);
  assert.ok(fake.values.has('sub:phone'));
  fake.server.close();
});

await test('an address that you added to the project by hand stays', async () => {
  const fake = await fakeCloudflare();
  await runOn(fake).done();
  const own = { name: 'alias.example.com' };
  const headers = { authorization: 'Bearer cf-token' };
  await fetch(`${fake.base}/accounts/acc/pages/projects/${PROJECT}/domains`, { method: 'POST', headers, body: JSON.stringify(own) });
  fake.calls.length = 0;
  await runOn(fake, { hostname: 'app.example.com' }).done();
  assert.deepEqual(fake.calls.filter((call) => call.startsWith('DELETE') && call.includes('alias')), []);
  assert.ok(fake.calls.includes(`DELETE /accounts/acc/pages/projects/${PROJECT}/domains/review.example.com`));
  fake.server.close();
});

await test('a hostname outside Cloudflare, or with another record, is left to you', async () => {
  const outside = await fakeCloudflare({ zone: 'other.example' });
  const { done, lines } = runOn(outside);
  await done();
  assert.ok(lines.some((line) => line.startsWith('To do by hand: add a CNAME record for review.example.com')));
  outside.server.close();
  const taken = await fakeCloudflare();
  taken.records.push({ type: 'A', content: '192.0.2.1' });
  const second = runOn(taken);
  await second.done();
  assert.equal(taken.records.length, 1);
  assert.ok(second.lines.some((line) => line.startsWith('Left alone: review.example.com already has a A record')));
  taken.server.close();
});

await test('a dry run sends no writes, and prints neither addresses nor keys', async () => {
  const fake = await fakeCloudflare();
  const { done, lines } = runOn(fake, { dryRun: true });
  await done();
  assert.deepEqual(writesIn(fake.calls), []);
  assert.equal(lines.filter((line) => line.startsWith('Would send ')).length, 8);
  assert.doesNotMatch(lines.join('\n'), /@example\.com|"d":/);
  fake.server.close();
});

await test('a dry run works without an account', async () => {
  const { done, lines } = runOn(null, { dryRun: true });
  await done();
  assert.match(lines[0] ?? '', /No Cloudflare account given/);
  assert.equal(lines.filter((line) => line.startsWith('Would send ')).length, 7);
  assert.throws(() => runOn(null), /CLOUDFLARE_ACCOUNT_ID/);
});

await test('a missing permission or reviewer stops the setup with the reason', async () => {
  const fake = await fakeCloudflare();
  await assert.rejects(runOn(fake, { token: 'wrong' }).done(), /answered 403 .*Authentication error Check the permissions/);
  await assert.rejects(runOn(fake, { emails: ' ,' }).done(), /REVIEWER_EMAILS/);
  assert.deepEqual(writesIn(fake.calls), []);
  fake.server.close();
});
