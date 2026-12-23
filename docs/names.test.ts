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

await test('the docs and examples to copy name the version of this release', () => {
  const { version } = z.object({ version: z.string() }).parse(JSON.parse(read('../package.json')));
  const named = ['../README.md', 'pages/start.md', 'pages/recorder.md', '../examples/review-app/doubletake-review.yml']
    .map((file) => [...read(file).matchAll(/doubletake\/action@(\S+)|repository: CasHil\/doubletake\n +ref: (\S+)/g)].map((match) => match[1] ?? match[2]));
  assert.ok(named.every((found) => found.length > 0));
  assert.deepEqual(new Set(named.flat()), new Set([`v${version}`]));
  assert.match(read('../CHANGELOG.md'), new RegExp(`^## ${version.replaceAll('.', '\\.')}$`, 'm'));
});

const workflow = (file: string): string | undefined => /```yaml\nname: Doubletake\n[\s\S]*?```/.exec(read(file))?.[0];

await test('the README has the same workflow to copy as the start page', () => {
  assert.ok(workflow('../README.md'));
  assert.equal(workflow('../README.md'), workflow('pages/start.md'));
});
