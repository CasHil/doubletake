import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readRecordSettings, setupFile, startFor } from './settings.ts';
import { CouldNotRun } from './errors.ts';

const base = {
  DOUBLETAKE_PORT: '3000',
  DOUBLETAKE_READY_PATH: '/',
  DOUBLETAKE_BUILD_TIMEOUT: '120',
  DOUBLETAKE_START_TIMEOUT: '30',
  DOUBLETAKE_CHECKOUTS: '/work',
  DOUBLETAKE_OUT: '/out',
};

function settingsFrom(env: Record<string, string>): ReturnType<typeof readRecordSettings> {
  const before = { ...process.env };
  for (const key of Object.keys(process.env)) if (key.startsWith('DOUBLETAKE_')) delete process.env[key];
  Object.assign(process.env, env);
  try {
    return readRecordSettings();
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  }
}

await test('timeouts are given in seconds, blank options count as not set', () => {
  const settings = settingsFrom({ ...base, DOUBLETAKE_START: '  ', DOUBLETAKE_SETUP: ' setup.sh ' });
  assert.equal(settings.DOUBLETAKE_BUILD_TIMEOUT, 120_000);
  assert.equal(settings.DOUBLETAKE_START_TIMEOUT, 30_000);
  assert.equal(settings.DOUBLETAKE_START, null);
  assert.equal(settings.DOUBLETAKE_SETUP, 'setup.sh');
  assert.equal(settings.DOUBLETAKE_WORKING_DIRECTORY, '.');
});

await test('a port out of range, a ready path without a slash or a timeout of zero is refused', () => {
  assert.throws(() => settingsFrom({ ...base, DOUBLETAKE_PORT: '70000' }));
  assert.throws(() => settingsFrom({ ...base, DOUBLETAKE_READY_PATH: 'health' }));
  assert.throws(() => settingsFrom({ ...base, DOUBLETAKE_START_TIMEOUT: '0' }));
});

await test('the setup script is looked up in the checkout of the pull request', () => {
  assert.equal(setupFile(settingsFrom(base)), null);
  assert.equal(setupFile(settingsFrom({ ...base, DOUBLETAKE_SETUP: 'ci/login.sh' })), path.resolve('/work', 'pr', 'ci/login.sh'));
});

await test('without a url or a start command there is no app to play, and it says which side', async () => {
  const start = startFor('base', settingsFrom(base));
  await assert.rejects(start(), (error: unknown) => error instanceof CouldNotRun && /"base-url" or "start"/.test(error.message));
  const pr = startFor('pr', settingsFrom(base));
  await assert.rejects(pr(), /"pr-url" or "start"/);
});
