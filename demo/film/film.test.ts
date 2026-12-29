import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { demos, outdated } from './film.ts';
import { madeFrom, ROOT, stampOf } from './stamps.ts';

const everythingFresh = (): Record<string, string> => Object.fromEntries(Object.entries(demos).map(([name, demo]) => [name, stampOf(demo)]));

await test('every clip and picture of a demo was made with the code as it is now', () => {
  assert.deepEqual(outdated(), [], 'The recorder or a demo changed, so its clips and pictures show the old look. Run `pnpm run film` and commit what it makes. The clips of the real apps also need a push, `git push origin demo-clips`; without that right, say in the pull request that a maintainer has to film them. They also show in the README, in the docs and in other places that link to them.');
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

await test('the clips of the real apps are online', async () => {
  const clips = readFileSync(join(ROOT, 'docs/pages/demos.md'), 'utf8').match(/https:\/\/raw\.githubusercontent\.com\/[^"]+\.webp/g) ?? [];
  assert.ok(clips.length >= 12, `docs/pages/demos.md shows ${clips.length} clips and pictures.`);
  const answers = await Promise.all(clips.map(async (clip) => ({ clip, status: (await fetch(clip, { method: 'HEAD' })).status })));
  assert.deepEqual(answers.filter(({ status }) => status !== 200), [], 'Run `git push origin demo-clips`.');
});
