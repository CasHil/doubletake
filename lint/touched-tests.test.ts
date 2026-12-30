import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import test, { type TestContext } from 'node:test';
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

function folderFor(t: TestContext): (name: string, code: string) => string {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'touched-')));
  t.after(() => { fs.rmSync(folder, { recursive: true }); });
  return (name, code) => {
    fs.writeFileSync(path.join(folder, name), code);
    return path.join(folder, name);
  };
}

await test('a test is touched when something it reaches changed, the nearest test first', () => {
  assert.deepEqual(touchedTests(['format/results.ts'], imports, tests), ['steps/steps.test.ts', 'film/take.test.ts']);
  assert.deepEqual(touchedTests(['format/results.ts', 'film/take.test.ts'], imports, tests), ['film/take.test.ts', 'steps/steps.test.ts']);
});

await test('a test that reads a changed file is touched, and one that nothing reaches is not', () => {
  assert.deepEqual(touchedTests(['README.md'], imports, tests), ['docs/site.test.ts']);
  assert.deepEqual(touchedTests(['LICENSE'], imports, tests), []);
});

await test('a script that a test starts counts, with what that script imports', async (t) => {
  const file = folderFor(t);
  const started = path.relative('.', file('started.test.ts', "spawn('node', ['record.ts']);"));
  file('record.ts', "import { take } from './take.ts';\nconsole.log(take);");
  const imported = path.relative('.', file('take.ts', "export const take = 'before';"));
  assert.equal(stepsTo(started, await importsOf([started])).get(imported), 2);
});

await test('a test that is still running when the time is up neither passed nor failed', async (t) => {
  const file = folderFor(t);
  const good = file('good.ts', '');
  const bad = file('bad.ts', 'throw new Error("The bill is wrong")');
  const slow = file('slow.ts', 'setTimeout(() => {}, 60_000)');
  const said: string[] = [];
  const outcome = await runFor(3000, [good, bad, slow], (text) => { said.push(text); });
  assert.deepEqual(outcome, { passed: [good], failed: [bad], unfinished: [slow] });
  assert.match(said.join(''), /The bill is wrong/);
});

await test('when the time is up, what a test started stops too, and its temporary files are gone', async (t) => {
  const file = folderFor(t);
  const beat = file('beat.txt', '');
  const leftFolder = file('left.txt', '');
  file('child.ts', "import fs from 'node:fs'; setInterval(() => fs.appendFileSync(import.meta.dirname + '/beat.txt', '.'), 50);");
  const starts = file('starts.ts', `import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os';
    fs.writeFileSync(import.meta.dirname + '/left.txt', fs.mkdtempSync(os.tmpdir() + '/left-'));
    spawn(process.execPath, [import.meta.dirname + '/child.ts'], { stdio: 'inherit', detached: true });`);
  assert.deepEqual((await runFor(3000, [starts], () => {})).unfinished, [starts]);
  const beats = fs.readFileSync(beat, 'utf8').length;
  assert.ok(beats > 0);
  await setTimeout(500);
  assert.equal(fs.readFileSync(beat, 'utf8').length, beats);
  assert.equal(fs.existsSync(fs.readFileSync(leftFolder, 'utf8')), false);
  assert.notEqual(fs.readFileSync(leftFolder, 'utf8'), '');
});
