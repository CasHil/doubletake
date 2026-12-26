import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn, memoryStore } from '../demo/app.ts';
import { fakeGitHub, fakePr, type FakePr } from '../demo/github.ts';
import { looksTheSame, showsNew } from '../demo/results.ts';
import { approvalOf, promiseOf } from './approval.ts';
import { notify } from './notify.ts';
import { newVapidKeys, VAPID_PRIVATE, VAPID_PUBLIC } from './push.ts';

async function phoneStore(approved: FakePr) {
  const keys = await newVapidKeys();
  return memoryStore(new Map([
    [VAPID_PUBLIC, keys.publicKey], [VAPID_PRIVATE, JSON.stringify(keys.privateJwk)],
    ['approved:acme/site#7', approvalOf({ sha: approved.sha, base: 'main', change: null, promise: await promiseOf(approved) })], ['sub:a', JSON.stringify({ endpoint: 'https://push.example/1' })],
  ]));
}

await test('a run merges what you approved and announces what is ready, once', async () => {
  const approved = fakePr({ number: 7, results: showsNew() });
  const prs = [approved, fakePr({ number: 8, results: showsNew() }), fakePr({ number: 9, checks: null, results: showsNew() }), fakePr({ number: 10, results: looksTheSame() })];
  const store = await phoneStore(approved);
  const sent: string[] = [];
  const app = { ...appOn(fakeGitHub({ prs }), { nothingToCompare: 'hide' }), store, contact: 'https://review.example.com', post: async (endpoint: string) => { sent.push(endpoint); return 201; } };
  assert.deepEqual(await notify(app), ['Merged #7.', '1 newly ready, 1 notifications sent.']);
  assert.deepEqual(await notify(app), ['0 newly ready, 0 notifications sent.']);
  assert.deepEqual(sent, ['https://push.example/1']);
});

await test('a pull request that does not load does not hold up the others', async () => {
  const keys = await newVapidKeys();
  const [lost, approved] = [fakePr({ number: 6, results: showsNew() }), fakePr({ number: 7, results: showsNew() })];
  const store = memoryStore(new Map([
    [VAPID_PUBLIC, keys.publicKey], [VAPID_PRIVATE, JSON.stringify(keys.privateJwk)],
    ['approved:acme/site#7', approvalOf({ sha: approved.sha, base: 'main', change: null, promise: await promiseOf(approved) })],
  ]));
  const fake = fakeGitHub({ prs: [lost, approved], failing: (call) => (call.includes(`head_sha=${lost.sha}`) ? 403 : null) });
  const app = { ...appOn(fake), store, contact: 'https://review.example.com', post: async () => 201 };
  assert.deepEqual(await notify(app), ['#6 did not load.', 'Merged #7.', '0 newly ready, 0 notifications sent.']);
});

await test('an approved PR that GitHub fails to answer for while it merges stays approved', async () => {
  const approved = fakePr({ number: 7, results: showsNew() });
  let asked = 0;
  const fake = fakeGitHub({ prs: [approved], failing: (call) => (call.endsWith('/pulls/7') && (asked += 1) > 1 ? 502 : null) });
  const store = await phoneStore(approved);
  const approval = await store.get('approved:acme/site#7');
  const lines = await notify({ ...appOn(fake), store, contact: 'https://review.example.com', post: async () => 201 });
  assert.deepEqual(lines, ["#7 isn't merged yet. GitHub answered 502 to #7.", '0 newly ready, 0 notifications sent.']);
  assert.ok(approval);
  assert.equal(await store.get('approved:acme/site#7'), approval);
});
