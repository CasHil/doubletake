import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { z } from 'zod';
import { parseSettings } from '../review/settings.ts';

const read = (file: string): string => fs.readFileSync(new URL(file, import.meta.url), 'utf8');

const tableNames = (page: string): string[] => [...page.matchAll(/^\| `([\w-]+)` \|/gm)].map((row) => row[1] ?? '');

await test('the pictures in the README stay at one commit, because npm shows an old README with the files of today', () => {
  const pictures = [...read('../README.md').matchAll(/!\[[^\]]*\]\(([^)]+)\)|<img [^>]*src="([^"]+)"/g)].map((picture) => picture[1] ?? picture[2] ?? '').filter((address) => !address.endsWith('/badge.svg?branch=main'));
  assert.ok(pictures.length > 0);
  for (const picture of pictures) assert.match(picture, /^https:\/\/raw\.githubusercontent\.com\/CasHil\/doubletake\/[0-9a-f]{40}\/docs\/images\//);
});

await test('the recorder page lists every input of the action, and no others', () => {
  const inputs = /\ninputs:\n([\s\S]*?)\nruns:/.exec(read('../action/action.yml'))?.[1] ?? '';
  const names = [...inputs.matchAll(/^ {2}([\w-]+):$/gm)].map((input) => input[1] ?? '');
  assert.ok(names.length > 0);
  assert.deepEqual(tableNames(read('pages/recorder.md')).toSorted(), names.toSorted());
});

await test('the review app page names every setting', () => {
  const settings = parseSettings(read('../examples/review-app/doubletake.json'));
  const page = read('pages/review.md');
  assert.deepEqual(Object.keys(settings).filter((name) => !page.includes(`\`${name}\``) && !page.includes(`"${name}"`)), []);
});

await test('the docs and examples to copy name the version of this release', () => {
  const { version } = z.object({ version: z.string() }).parse(JSON.parse(read('../package.json')));
  const named = ['../README.md', 'pages/start.md', 'pages/apps.md', 'pages/recorder.md', '../examples/review-app/doubletake-review.yml']
    .map((file) => [...read(file).matchAll(/doubletake\/action@(\S+)|repository: CasHil\/doubletake\n +ref: (\S+)|CasHil\/doubletake\/(v[^/]+)\/skills/g)].map((match) => match[1] ?? match[2] ?? match[3]));
  assert.ok(named.every((found) => found.length > 0));
  assert.deepEqual(new Set(named.flat()), new Set([`v${version}`]));
  assert.match(read('../CHANGELOG.md'), new RegExp(`^## ${version.replaceAll('.', '\\.')}$`, 'm'));
});

await test('the README links to the docs of the version it installs, not to those of the next one', () => {
  const { version } = z.object({ version: z.string() }).parse(JSON.parse(read('../package.json')));
  const linked = [...read('../README.md').matchAll(/(\S*)docs\/pages\//g)].map((match) => match[1] ?? '');
  assert.ok(linked.length > 0);
  for (const before of linked) assert.match(before, new RegExp(`CasHil/doubletake/(blob/)?v${version.replaceAll('.', '\\.')}/$`));
});

await test('the README shows a command that the version on npm has', () => {
  const { version } = z.object({ version: z.string() }).parse(JSON.parse(read('../package.json')));
  const command = version === '0.3.0' ? 'keep 1 --url http://localhost:3000' : 'to-playwright --check 1 --app http://localhost:3000';
  assert.match(read('../README.md'), new RegExp(`^npx @cashil/doubletake ${command}$`, 'm'));
});

const versions = (file: string): string[] => [...read(file).matchAll(/^## (\d+\.\d+\.\d+)$/gm)].map((heading) => heading[1] ?? '');

await test("the page with what's new has every version in the changelog", () => {
  assert.deepEqual(versions('../CHANGELOG.md').filter((version) => !versions('pages/new.md').includes(version)), []);
});

function workflow(file: string): string | undefined {
  const [block, indent = ''] = /^( *)```yaml\n\1name: Doubletake\n[\s\S]*?```/m.exec(read(file)) ?? [];
  return block?.split('\n').map((line) => line.slice(indent.length)).join('\n');
}

await test('the README has the same workflow to copy as the start page', () => {
  assert.ok(workflow('../README.md'));
  assert.equal(workflow('../README.md'), workflow('pages/start.md'));
});

await test('the dry run of the review app uses the version of this release', () => {
  const { version } = z.object({ version: z.string() }).parse(JSON.parse(read('../package.json')));
  assert.equal(/git clone --branch v(\S+)/.exec(read('pages/review.md'))?.[1], version);
});
