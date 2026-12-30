import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { importsOf, runFor, stepsTo, touchedTests } from './touched-tests.ts';

const imports = {
  'film/take.test.ts': ['film/take.ts'],
  'film/take.ts': ['steps/steps.ts'],
  'steps/steps.test.ts': ['steps/steps.ts'],
  'steps/steps.ts': ['format/results.ts'],
  'format/results.ts': ['steps/steps.ts'],
  'docs/site.test.ts': ['README.md'],
};
const tests = Object.keys(imports).filter((file) => file.endsWith('.test.ts'));

await test('a test is touched when something it reaches changed, the nearest test first', () => {
  assert.deepEqual(touchedTests(['format/results.ts'], imports, tests), ['steps/steps.test.ts', 'film/take.test.ts']);
  assert.deepEqual(touchedTests(['format/results.ts', 'film/take.test.ts'], imports, tests), ['film/take.test.ts', 'steps/steps.test.ts']);
});

await test('a test that reads a changed file is touched, and one that nothing reaches is not', () => {
  assert.deepEqual(touchedTests(['README.md'], imports, tests), ['docs/site.test.ts']);
  assert.deepEqual(touchedTests(['LICENSE'], imports, tests), []);
});

await test('a script that a test starts counts, with what that script imports', async () => {
  const found = await importsOf(['action/action.test.ts']);
  assert.ok(found['action/action.test.ts']?.includes('action/record-pull-request.ts'));
  assert.ok(stepsTo('action/action.test.ts', found).has('action/film/take.ts'));
});

await test('a test that is still running when the time is up neither passed nor failed', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'touched-'));
  t.after(() => { fs.rmSync(folder, { recursive: true }); });
  const file = (name: string, code: string): string => {
    fs.writeFileSync(path.join(folder, name), code);
    return path.join(folder, name);
  };
  const good = file('good.ts', '');
  const bad = file('bad.ts', 'throw new Error("The bill is wrong")');
  const slow = file('slow.ts', 'setTimeout(() => {}, 60_000)');
  const said: string[] = [];
  const outcome = await runFor(3000, [good, bad, slow], (text) => { said.push(text); });
  assert.deepEqual(outcome, { passed: [good], failed: [bad], unfinished: [slow] });
  assert.match(said.join(''), /The bill is wrong/);
});
