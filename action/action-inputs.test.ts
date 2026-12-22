import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const named = (text: string): string[] => [...new Set(text.match(/\bDOUBLETAKE_[A-Z_]+/g))].toSorted();

await test('the action hands values over as env, never inside a shell command, and only publishing gets the token', () => {
  const [, steps = ''] = fs.readFileSync(new URL('action.yml', import.meta.url), 'utf8').split('\nruns:\n');
  const interpolated = steps.split('\n').filter((line) => line.includes('${{'));
  assert.deepEqual(interpolated.filter((line) => !/^ {8}(?:[A-Z_]+|ref): (?:\$\{\{ [\w.-]+ \}\}[\w./]*)$/.test(line)), []);
  assert.deepEqual(named(steps), named(fs.readFileSync(new URL('settings.ts', import.meta.url), 'utf8')));
  assert.equal(steps.split('inputs.token').length, 2);
  assert.ok(steps.indexOf('inputs.token') > steps.indexOf('name: Publish the clips'));
});
