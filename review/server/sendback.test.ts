import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn } from '../demo/app.ts';
import { fakeGitHub, fakePr } from '../demo/github.ts';
import { cardFor } from './feed.ts';
import { sendBack } from './sendback.ts';

const pr = fakePr({ number: 7 });
const target = { repo: pr.repo, number: pr.number, sha: pr.sha };

await test('by default the reason is a comment on the PR, quoted line by line', async () => {
  const fake = fakeGitHub({ prs: [pr] });
  const app = appOn(fake);
  assert.deepEqual(await sendBack(app, target, ' Wrong colour.\nAlso in dark. '), { ok: true, message: 'Sent #7 back.' });
  assert.deepEqual(fake.writes, [{ call: 'POST /repos/acme/site/issues/7/comments', body: { body: '**Sent back from review**\n\n> Wrong colour.\n> Also in dark.' } }]);
  assert.equal((await cardFor(app, target))?.sentBack, true);
});

await test('with a dispatch, the reason only goes to the named repo', async () => {
  const fake = fakeGitHub({ prs: [pr] });
  await sendBack(appOn(fake, { sendBack: { via: 'dispatch', repo: 'acme/automation' } }), target, 'Wrong colour.');
  assert.deepEqual(fake.writes, [{
    call: 'POST /repos/acme/automation/dispatches',
    body: { event_type: 'doubletake-send-back', client_payload: { ...target, reason: 'Wrong colour.' } },
  }]);
});

await test('an empty reason, a closed PR or a repo that is not shown sends nothing', async () => {
  const fake = fakeGitHub({ prs: [fakePr({ number: 7, state: 'closed' })] });
  const app = appOn(fake);
  assert.equal((await sendBack(app, target, '  ')).message, 'Say what needs to change.');
  assert.equal((await sendBack(app, target, 'x')).ok, false);
  assert.equal((await sendBack(app, { ...target, repo: 'other/site' }, 'x')).ok, false);
  assert.deepEqual(fake.writes, []);
});
