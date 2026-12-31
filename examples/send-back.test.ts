import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflow = readFileSync(new URL('send-back.yml', import.meta.url), 'utf8');
const blocks = (key: string): string[] =>
  [...workflow.matchAll(new RegExp(`^( +)${key}: \\|\\n((?:\\1 +.*\\n|\\n)+)`, 'gm'))].map((match) => match[2] ?? '');

await test('no script or prompt has an expression pasted into it', () => {
  assert.equal(blocks('run').length, 4);
  assert.equal(blocks('prompt').length, 1);
  for (const block of [...blocks('run'), ...blocks('prompt')]) assert.doesNotMatch(block, /\$\{\{/);
});

await test('the reason is only ever read from the environment', () => {
  assert.deepEqual(workflow.match(/.*client_payload\.reason.*/g), ['          REASON: ${{ github.event.client_payload.reason }}']);
});

await test('the new description after a pick is only ever read from the environment, and is there before the push', () => {
  assert.deepEqual(workflow.match(/.*client_payload\.description.*/g), ['          DESCRIPTION: ${{ github.event.client_payload.description }}']);
  assert.match(workflow, /if \[ -n "\$DESCRIPTION" \][^]*gh api -X PATCH "repos\/\$REPO\/pulls\/\$NUMBER"[^]*git push "https/);
});

await test('no job gets write permission, and the job with Claude never sees the push token', () => {
  assert.doesNotMatch(workflow, /^ +[a-z-]+: write$/m);
  assert.doesNotMatch(workflow.slice(workflow.indexOf('\njobs:'), workflow.indexOf('\n  push:')), /SEND_BACK_TOKEN/);
});
