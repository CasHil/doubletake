import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

await test('the new description after a pick is only ever read from the environment', () => {
  assert.deepEqual(workflow.match(/.*client_payload\.description.*/g), ['          DESCRIPTION: ${{ github.event.client_payload.description }}']);
});

const COMMANDS = {
  git: '[ "$1" != diff ] || exit 0\n[ "$1" != push ] || { echo push >> "$LOG"; exit "$REFUSED"; }',
  gh: 'if [ "$2" = -X ]; then echo "describe $(jq -c .body)" >> "$LOG"; else cat "$PULL"; fi',
};

function pushFix({ description = 'New', body = 'Old "text"\r\n', sha = 'a1', refused = false }: { description?: string; body?: string; sha?: string; refused?: boolean }): { done: string[]; ok: boolean } {
  const folder = mkdtempSync(join(tmpdir(), 'send-back-'));
  const at = (name: string): string => join(folder, name);
  for (const [name, script] of Object.entries(COMMANDS)) {
    writeFileSync(at(name), `#!/bin/bash\n${script}\n`);
    chmodSync(at(name), 0o755);
  }
  writeFileSync(at('pull.json'), JSON.stringify({ body, head: { sha } }));
  const replaces = createHash('sha256').update('Old "text"\r\n').digest('hex');
  const env = { PATH: `${folder}:${process.env['PATH']}`, LOG: at('log'), PULL: at('pull.json'), REFUSED: refused ? '1' : '0', RUNNER_TEMP: folder, REPO: 'acme/shop', REF: 'split', SHA: 'a1', NUMBER: '7', DESCRIPTION: description, REPLACES: replaces, PUSH_TOKEN: 'token' };
  const { status } = spawnSync('bash', ['-e', '-c', blocks('run').at(-1) ?? ''], { env });
  const done = existsSync(at('log')) ? readFileSync(at('log'), 'utf8').trim().split('\n') : [];
  rmSync(folder, { recursive: true });
  return { done, ok: status === 0 };
}

await test('a pick puts the new description there before the push, and a send-back leaves the description alone', () => {
  assert.deepEqual(pushFix({}), { done: ['describe "New"', 'push'], ok: true });
  assert.deepEqual(pushFix({ description: '' }), { done: ['push'], ok: true });
});

await test('a pick changes nothing when the pull request changed since, and puts the description back when the push is refused', () => {
  assert.deepEqual(pushFix({ sha: 'b2' }), { done: [], ok: false });
  assert.deepEqual(pushFix({ body: 'Edited' }), { done: [], ok: false });
  assert.deepEqual(pushFix({ refused: true }), { done: ['describe "New"', 'push', String.raw`describe "Old \"text\"\r\n"`], ok: false });
  assert.deepEqual(pushFix({ refused: true, description: '' }), { done: ['push'], ok: false });
});

await test('no job gets write permission, and the job with Claude never sees the push token', () => {
  assert.doesNotMatch(workflow, /^ +[a-z-]+: write$/m);
  assert.doesNotMatch(workflow.slice(workflow.indexOf('\njobs:'), workflow.indexOf('\n  push:')), /SEND_BACK_TOKEN/);
});
