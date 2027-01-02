import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { command, runCommand } from './cli.ts';

const dirs: string[] = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const settings = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cli-'));
  dirs.push(dir);
  const file = join(dir, 'doubletake.json');
  writeFileSync(file, JSON.stringify({ show: { owner: 'acme' }, cloudflareProject: 'acme-doubletake', accessTeam: 'acme' }));
  return file;
};
const env = { CLOUDFLARE_ACCOUNT_ID: 'account', CLOUDFLARE_API_TOKEN: 'token' };

await test('the command reads the settings that --settings names, and a dry run is off unless asked for', () => {
  const run = command(['--settings', settings()], env);
  assert.equal(run.settings.cloudflareProject, 'acme-doubletake');
  assert.equal(run.dryRun, false);
  assert.equal(run.api.account, 'account');
  assert.equal(command(['--settings', settings(), '--dry-run'], env).dryRun, true);
});

await test('missing settings are named in the error, with the way to make them', () => {
  assert.throws(() => command(['--settings', '/nonexistent/doubletake.json'], env), /No settings at \/nonexistent\/doubletake\.json.*--settings/);
});

await test('print writes one line to the console', () => {
  const lines: unknown[][] = [];
  const log = console.log;
  console.log = (...line: unknown[]) => { lines.push(line); };
  try {
    command(['--settings', settings()], env).print('hello');
  } finally {
    console.log = log;
  }
  assert.deepEqual(lines, [['hello']]);
});

await test('a failed command prints its message and sets a failing exit code; a good one leaves both alone', async () => {
  const errors: unknown[][] = [];
  const error = console.error;
  const before = process.exitCode;
  console.error = (...line: unknown[]) => { errors.push(line); };
  try {
    await runCommand(async () => {});
    assert.deepEqual(errors, []);
    assert.equal(process.exitCode, before);
    await runCommand(async () => { throw new Error('boom'); });
    await runCommand(async () => { throw 'plain'; });
    assert.deepEqual(errors, [['boom'], ['plain']]);
    assert.equal(process.exitCode, 1);
  } finally {
    console.error = error;
    process.exitCode = before;
  }
});
