import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { complaints, examples, knownVerbs, stepsInTable, verbOf } from './examples.ts';

const FILES = ['../README.md', '../demo/README.md', 'pages/index.md', 'pages/demos.md', 'pages/start.md', 'pages/criteria.md', '../skills/doubletake/SKILL.md'];
const STEP_LISTS = ['pages/criteria.md', '../skills/doubletake/SKILL.md'];
const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');

for (const file of FILES) {
  await test(`the examples in ${file} are read the way the text says`, () => {
    const found = examples(read(file));
    assert.notEqual(found.length, 0);
    for (const { code, wrong } of found) assert.equal(complaints(code).length > 0, wrong, `${code}\n${complaints(code).join('\n')}`);
  });
}

for (const file of STEP_LISTS) {
  await test(`${file} lists every step once`, () => {
    assert.deepEqual(stepsInTable(read(file)).map(verbOf).toSorted(), knownVerbs().toSorted());
  });
}

const doubletakeSteps = (markdown: string): string[] =>
  [...markdown.matchAll(/^```yaml\n([\s\S]*?)^```/gm)]
    .flatMap(([, code = '']) => code.split(/^ *- uses: /m))
    .filter((step) => step.startsWith('CasHil/doubletake/action@'));

for (const file of ['pages/start.md', 'pages/apps.md', 'pages/recorder.md']) {
  await test(`every Doubletake step in ${file} says once how to reach the app`, () => {
    const steps = doubletakeSteps(read(file));
    assert.notEqual(steps.length, 0);
    for (const step of steps) assert.equal(step.match(/^ +(start|pr-url):/gm)?.length, 1, step);
  });
}
