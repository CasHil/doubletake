import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { choiceFrom, originOf } from './choice.ts';
import { criteriaIn } from './keep.ts';

const BODY = '## Criteria\n\n1. **Search**\n   Given /\n   - Then see "Tea"\n2. **Pay**\n   Given /\n   - Then see "Paid"\n';
const APP = 'http://localhost:3000';
const HELP = `The checks of this pull request:\n  1. Search\n  2. Pay\n\nRun for example:\n  npx @cashil/doubletake to-playwright --check 1 --app ${APP}`;
const choose = (check?: string, app?: string): ReturnType<typeof choiceFrom> => choiceFrom(criteriaIn(BODY), { check, app });

await test('a check and an address are all it needs', () => {
  assert.deepEqual(choose('2', `${APP}/shop`), { n: 2, url: APP });
});

await test('what is missing or wrong comes with the checks and the whole command', () => {
  assert.throws(() => choose(undefined, APP), { message: `--check is missing: the number of the check to turn into a test.\n\n${HELP}` });
  assert.throws(() => choose('1'), { message: `--app is missing: the address where your app is running.\n\n${HELP}` });
  for (const wrong of ['0', '3', '1.5', '', 'Pay']) assert.throws(() => choose(wrong, APP), { message: `--check needs a number from 1 to 2.\n\n${HELP}` });
  assert.throws(() => choose('1', 'localhost:3000'), { message: `--app needs a full address, such as ${APP}.\n\n${HELP}` });
});

await test('an address keeps only its origin', () => {
  assert.equal(originOf('--app', 'https://example.com/shop?a=b'), 'https://example.com');
  for (const wrong of ['3000', 'ftp://localhost:3000', 'http://']) assert.throws(() => originOf('--old-app', wrong), /^Error: --old-app needs a full address/);
});

await test('the command never waits for an answer, and the old name points to the new one', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-choice-'));
  t.after(() => { fs.rmSync(folder, { recursive: true, force: true }); });
  const body = path.join(folder, 'body.md');
  fs.writeFileSync(body, BODY);
  const answer = JSON.stringify({ number: 12, title: 'Sell tea', body: BODY });
  fs.writeFileSync(path.join(folder, 'gh'), `#!/bin/sh\ncat <<'END'\n${answer}\nEND\n`, { mode: 0o755 });
  const PATH = `${folder}${path.delimiter}${process.env['PATH'] ?? ''}`;
  const run = (...args: string[]): { status: number | null; stdout: string; stderr: string } =>
    spawnSync(process.execPath, [fileURLToPath(new URL('main.ts', import.meta.url)), ...args], { cwd: folder, env: { ...process.env, PATH }, encoding: 'utf8', stdio: 'pipe', timeout: 30_000 });
  const missing = run('to-playwright', '--body', body);
  assert.equal(missing.status, 1);
  assert.ok(missing.stderr.endsWith(`${HELP}\n`));
  assert.match(run('to-playwright').stderr, /^Using pull request 12: Sell tea\n\n--check is missing[\s\S]*1\. Search/);
  const old = run('keep', '1', '--url', APP);
  assert.deepEqual([old.status, old.stderr], [1, `\`keep\` is now \`to-playwright\`: npx @cashil/doubletake to-playwright --check 1 --app ${APP}\n`]);
  assert.equal(run('--help').status, 0);
});
