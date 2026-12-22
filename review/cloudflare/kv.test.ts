import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudflare } from './api.ts';
import { fakeCloudflare } from './fake.ts';
import { findStore, makeStore, remoteStore } from './kv.ts';

const PROJECT = 'acme-doubletake';

await test('the store is made once, found by the project name, and lists, reads and deletes by key', async () => {
  const fake = await fakeCloudflare();
  const api = cloudflare({ account: 'acc', token: 'cf-token', base: fake.base, dryRun: false, print: () => {} });
  assert.equal(await findStore(api, PROJECT), null);
  const id = await makeStore(api, PROJECT);
  assert.equal(await findStore(api, PROJECT), id);
  assert.equal(await findStore(api, 'other'), null);
  const store = remoteStore(api, id);
  await store.put('sub:a/b', 'x');
  assert.deepEqual(await store.list('sub:'), [{ key: 'sub:a/b', value: 'x' }]);
  await store.delete('sub:a/b');
  assert.equal(await store.get('sub:a/b'), null);
  fake.server.close();
});

await test('a dry run prints the write without its value and sends nothing', async () => {
  const fake = await fakeCloudflare();
  const lines: string[] = [];
  const api = cloudflare({ account: 'acc', token: 'cf-token', base: fake.base, dryRun: true, print: (line) => lines.push(line) });
  await remoteStore(api, await makeStore(api, PROJECT)).put('vapid:private', 'secret');
  assert.match(lines[1] ?? '', /^Would send PUT .*vapid%3Aprivate <value>$/);
  assert.deepEqual(fake.calls, []);
  fake.server.close();
});

await test('a refused call says what Cloudflare answered', async () => {
  const fake = await fakeCloudflare();
  const api = cloudflare({ account: 'acc', token: 'wrong', base: fake.base, dryRun: false, print: () => {} });
  await assert.rejects(findStore(api, PROJECT), /answered 403 .*Authentication error Check the permissions/);
  await assert.rejects(makeStore(api, PROJECT), /answered 403 to POST/);
  fake.server.close();
});
