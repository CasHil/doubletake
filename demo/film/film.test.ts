import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { demos, outdated } from './film.ts';
import { ROOT, stampOf } from './stamps.ts';

const everythingFresh = (): Record<string, string> => Object.fromEntries(Object.entries(demos).map(([name, demo]) => [name, stampOf(demo)]));

await test('every clip and picture of a demo was made with the code as it is now', () => {
  assert.deepEqual(outdated(), [], 'The recorder or a demo changed, so its clips and pictures show the old look. Run `pnpm run film` and commit what it makes. They also show in the README, in the docs and in other places that link to them.');
});

await test('every clip and picture that a demo makes is there', () => {
  const missing = Object.values(demos).flatMap(({ makes }) => makes).filter((file) => !existsSync(join(ROOT, file)));
  assert.deepEqual(missing, []);
});

await test('the README shows the newest clips, not those of an older commit', () => {
  const pictures = [...readFileSync(join(ROOT, 'README.md'), 'utf8').matchAll(/<img [^>]*src="([^"]+)"/g)].map(([, address = '']) => address);
  assert.ok(pictures.length > 0);
  for (const address of pictures) {
    const [, file] = address.split('/doubletake/main/');
    assert.ok(file !== undefined && existsSync(join(ROOT, file)), `${address} should be a file in this repository, on main.`);
  }
});

await test('only the demo that changed is outdated', () => {
  assert.deepEqual(outdated(everythingFresh()), []);
  assert.deepEqual(outdated({ ...everythingFresh(), bill: 'older' }), ['bill']);
});
