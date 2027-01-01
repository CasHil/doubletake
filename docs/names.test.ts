import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { z } from 'zod';
import { parseSettings } from '../review/settings.ts';
import { forGitHub, forNpm } from './readme.ts';
import { pages } from './site.ts';

const read = (file: string): string => fs.readFileSync(new URL(file, import.meta.url), 'utf8');

const tableNames = (page: string): string[] => [...page.matchAll(/^\| `([\w-]+)` \|/gm)].map((row) => row[1] ?? '');

const picturesOf = (text: string): string[] => [...text.matchAll(/!\[[^\]]*\]\(([^)]+)\)|<img [^>]*src="([^"]+)"/g)].map((picture) => picture[1] ?? picture[2] ?? '').filter((address) => !address.endsWith('/badge.svg?branch=main') && !address.startsWith('https://img.shields.io/'));

await test('the README shows the pictures of today on GitHub, and those of its own version on npm', () => {
  const readme = read('../README.md');
  const files = picturesOf(readme).map((address) => address.replace('https://raw.githubusercontent.com/CasHil/doubletake/main/docs/images/', ''));
  assert.ok(files.length > 0);
  for (const file of files) assert.ok(fs.existsSync(new URL(`images/${file}`, import.meta.url)), file);
  assert.deepEqual(picturesOf(forNpm(readme, '9.8.7')), files.map((file) => `https://raw.githubusercontent.com/CasHil/doubletake/v9.8.7/docs/images/${file}`));
  assert.equal(forGitHub(forNpm(readme, '9.8.7'), '9.8.7'), readme);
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
  assert.match(read('../README.md'), /^npx @cashil\/doubletake to-playwright --check 1 --app http:\/\/localhost:3000$/m);
});

const withoutLinks = (text: string): string => text.replaceAll(/\[([^\]]+)\]\([^)]+\)/g, '$1').replaceAll(/\s+/g, ' ');

await test('npm, the README and the docs describe Doubletake in the same words', () => {
  const { description } = z.object({ description: z.string() }).parse(JSON.parse(read('../package.json')));
  const what = pages.find((page) => page.slug === 'index')?.about ?? '';
  const readme = withoutLinks(read('../README.md'));
  const thePackage = /The npm package [^.]+\./.exec(readme)?.[0] ?? '';
  assert.ok(what !== '' && thePackage !== '');
  assert.ok(readme.includes(` ${what} `), `The README should open with: ${what}`);
  assert.equal(description, `${what} ${thePackage}`);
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
