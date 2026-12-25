import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn, memoryStore } from '../demo/app.ts';
import { fakeGitHub, fakePr, looksTheSame, showsNew, type FakePr } from '../demo/github.ts';
import { approvalOf } from './approval.ts';
import { cardFor } from './feed.ts';
import { notify } from './notify.ts';
import { newVapidKeys, VAPID_PRIVATE, VAPID_PUBLIC } from './push.ts';

async function phoneStore(approved: FakePr) {
  const keys = await newVapidKeys();
  return memoryStore(new Map([
    [VAPID_PUBLIC, keys.publicKey], [VAPID_PRIVATE, JSON.stringify(keys.privateJwk)],
    ['approved:acme/site#7', approvalOf({ sha: approved.sha, base: 'main', change: null, seen: (await cardFor(appOn(fakeGitHub({ prs: [approved] })), { repo: 'acme/site', number: 7 }))?.seen ?? '' })], ['sub:a', JSON.stringify({ endpoint: 'https://push.example/1' })],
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

await test('a PR that GitHub fails to answer for holds up no other one', async () => {
  const approved = fakePr({ number: 7, results: showsNew() });
  const prs = [fakePr({ number: 6, results: showsNew() }), approved, fakePr({ number: 8, results: showsNew() })];
  const run = async (broken: string): Promise<string[]> => {
    const fake = fakeGitHub({ prs: prs.map((pr) => ({ ...pr })), failing: (call) => (call.endsWith(broken) ? 502 : null) });
    return notify({ ...appOn(fake), store: await phoneStore(approved), contact: 'https://review.example.com', post: async () => 201 });
  };
  assert.deepEqual(await run('/pulls/6'), ['#6 did not load.', 'Merged #7.', '1 newly ready, 1 notifications sent.']);
  let asked = 0;
  const fake = fakeGitHub({ prs, failing: (call) => (call.endsWith('/pulls/7') && (asked += 1) > 1 ? 502 : null) });
  const lines = await notify({ ...appOn(fake), store: await phoneStore(approved), contact: 'https://review.example.com', post: async () => 201 });
  assert.deepEqual(lines, ["#7 isn't merged yet. GitHub answered 502 to #7.", '2 newly ready, 1 notifications sent.']);
});
