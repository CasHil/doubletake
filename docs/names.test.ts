import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { z } from 'zod';

const read = (file: string): string => fs.readFileSync(new URL(file, import.meta.url), 'utf8');

const tableNames = (page: string): string[] => [...page.matchAll(/^\| `([\w-]+)` \|/gm)].map((row) => row[1] ?? '');

await test('the recorder page lists every input of the action, and no others', () => {
  const inputs = /\ninputs:\n([\s\S]*?)\nruns:/.exec(read('../action/action.yml'))?.[1] ?? '';
  const names = [...inputs.matchAll(/^ {2}([\w-]+):$/gm)].map((input) => input[1] ?? '');
  assert.ok(names.length > 0);
  assert.deepEqual(tableNames(read('pages/recorder.md')).toSorted(), names.toSorted());
});

await test('the review app page names every setting', () => {
  const settings = z.record(z.string(), z.unknown()).parse(JSON.parse(read('../examples/review-app/doubletake.json')));
  const page = read('pages/review.md');
  assert.deepEqual(Object.keys(settings).filter((name) => !page.includes(`\`${name}\``) && !page.includes(`"${name}"`)), []);
});
