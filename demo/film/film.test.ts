import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { demos, outdated } from './film.ts';
import { madeFrom, ROOT, stampOf } from './stamps.ts';

const everythingFresh = (): Record<string, string> => Object.fromEntries(Object.entries(demos).map(([name, demo]) => [name, stampOf(demo)]));

await test('every clip and picture of a demo was made with the code as it is now', () => {
  assert.deepEqual(outdated(), [], 'The recorder or a demo changed, so its clips and pictures show the old look. Run `pnpm run film` and commit what it makes. They also show in the README, in the docs and in other places that link to them.');
});

await test('every clip and picture that a demo makes is there', () => {
  const missing = Object.values(demos).flatMap(({ makes }) => makes).filter((file) => !existsSync(join(ROOT, file)));
  assert.deepEqual(missing, []);
});

await test('only the demo that changed is outdated', () => {
  assert.deepEqual(outdated(everythingFresh()), []);
  assert.deepEqual(outdated({ ...everythingFresh(), bill: 'older' }), ['bill']);
});

await test('a demo is made from all the code that its script uses, also through other files', () => {
  const files = madeFrom({ script: 'demo/film/bill.ts', shows: ['demo/app'], makes: [] });
  for (const file of ['action/record.ts', 'action/film/captions.ts', 'action/steps/steps.ts', 'format/criteria.ts', 'demo/app/page.ts']) assert.ok(files.includes(file), file);
  assert.deepEqual(files.filter((file) => file.endsWith('.test.ts')), []);
});
