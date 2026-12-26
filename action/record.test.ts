import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { overall, results } from '../format/results.ts';
import { appFrom, type StartApp } from './apps.ts';
import { pagesFrom } from './pages.ts';
import { record } from './record.ts';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-record-'));
process.on('exit', () => { fs.rmSync(out, { recursive: true, force: true }); });

const fixture = (name: string): string => fileURLToPath(new URL(`fixture/${name}`, import.meta.url));

const app = (branch: string, start = 'node server.ts'): StartApp =>
  appFrom({ directory: fixture(branch), build: null, start, port: 4392, ready: { path: '/', loginAllowed: false }, buildTimeout: 5000, startTimeout: 10_000 });

const notStarted: StartApp = () => assert.fail('This app should not start.');

const COPIES = '1. Copying is confirmed\n   Given /\n   - When click "Copy"\n   - Then see "Copied"\n';

const defaults = { sha: 'a'.repeat(40), baseSha: 'b'.repeat(40), preview: null, base: app('base'), pr: app('pr'), setup: null, pages: [], out };

await test('films both branches from their checkouts and judges each criterion', async () => {
  const body = `## Criteria
${COPIES}
2. The page has a title
   Given / (kept)
   - Then see "Share this page"

3. The page always had a title
   Given /
   - Then see "Share this page"

4. Not a step
   Given /
   - dance "x"
<!-- doubletake: allow-more -->`;
  const recorded = await record({ ...defaults, body });
  assert.deepEqual(recorded.criteria.map((c) => [c.before?.held, c.after?.held, c.verdict]), [
    [false, true, 'pass'],
    [undefined, true, 'pass'],
    [true, true, 'fail'],
    [undefined, null, 'unchecked'],
  ]);
  assert.match(recorded.criteria[3]?.reason ?? '', /Unknown step/);
  assert.deepEqual(fs.readdirSync(out).toSorted(), ['1-after.webp', '1-before.webp', '2-after.webp', '3-after.webp', '3-before.webp', 'results.json']);
  assert.deepEqual(results.parse(JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8'))), recorded);
});

await test('a base branch that cannot start leaves the criterion unchecked, with its after take', async () => {
  const recorded = await record({ ...defaults, base: app('base', 'exit 1'), body: `## Criteria\n${COPIES}` });
  const [criterion] = recorded.criteria;
  assert.equal(criterion?.after?.clip, '1-after.webp');
  assert.equal(criterion.verdict, 'unchecked');
  assert.match(criterion.reason ?? '', /The base branch couldn't run: The start command exited with code 1/);
  assert.equal(overall(recorded), 'unchecked');
});

await test('a failing setup script leaves every criterion unchecked', async (t) => {
  t.mock.method(console, 'error', () => undefined);
  const recorded = await record({ ...defaults, setup: fixture('broken-setup.ts'), body: `## Criteria\n${COPIES}` });
  assert.deepEqual(recorded.criteria.map((c) => [c.verdict, c.reason]), [['unchecked', 'The setup script failed. The log says why.']]);
});

await test('compares the listed pages on both branches, and never guesses about one it could not compare', async () => {
  const pages = pagesFrom('/\n/pricing (phone, nl)\n\n/restless\n/broken\nhttps://evil.example');
  const recorded = await record({ ...defaults, pages, body: '## Criteria\n\nNone: only the build changes.' });
  assert.deepEqual(recorded.pages.map(({ look }) => look), ['same', 'different', 'unchecked', 'unchecked', 'unchecked']);
  assert.deepEqual(recorded.pages[1], { path: '/pricing', options: { phone: true, locale: 'nl' }, look: 'different', reason: null, before: 'page-2-before.png', after: 'page-2-after.png', spots: [{ before: 'page-2-spot-1-before.png', after: 'page-2-spot-1-after.png' }], moreSpots: 0, words: [{ kind: 'removed', text: 'Not found' }, { kind: 'added', text: 'Prices' }] });
  assert.match(recorded.pages[2]?.reason ?? '', /different on every visit/);
  assert.match(recorded.pages[3]?.reason ?? '', /answered 500/);
  assert.equal(overall(recorded), 'unchecked');
  assert.equal(overall({ ...recorded, pages: [] }), 'pass');
});

await test('names only changed words that a visitor can see or scroll to', async () => {
  const [page] = (await record({ ...defaults, pages: pagesFrom('/beside'), body: '## Criteria\n\nNone: only the build changes.' })).pages;
  assert.deepEqual(page?.words.map(({ text }) => text), ['Old terms', 'New terms', '', 'Contact', 'Privacy']);
});

await test('cuts the changed places out of a long page, also below something new, and names the changed words', async () => {
  const [first, dutch] = (await record({ ...defaults, pages: pagesFrom('/long\n/long (nl)'), body: '## Criteria\n\nNone: only the build changes.' })).pages;
  assert.deepEqual(first?.words, [
    { kind: 'added', text: 'A new paragraph pushes everything below it down.' },
    { kind: 'gap', text: '' }, { kind: 'removed', text: 'Step 50, slide 53 to 55' }, { kind: 'added', text: 'Step 50, slides 53 to 55' },
  ]);
  const sizes = first.spots.map(({ before, after }) => [before, after].map((file) => fs.readFileSync(path.join(out, file))).map((png) => [png.readUInt32BE(16), png.readUInt32BE(20) < 250]));
  assert.equal(sizes.length, 2);
  for (const [width, short] of sizes.flat()) assert.deepEqual([Number(width) <= 640, short], [true, true]);
  assert.notDeepEqual(dutch?.options, first.options);
  assert.deepEqual([dutch?.before, dutch?.spots], [first.before, first.spots]);
});

await test('a change is never "same" when it scrolls inside the page, appears on scroll or loads late, or when the page is not there', async () => {
  const { pages } = await record({ ...defaults, pages: pagesFrom('/shell\n/reveal\n/slow-news\n/pricng'), body: '## Criteria\n\nNone: only the build changes.' });
  assert.deepEqual(pages.map(({ look }) => look), ['different', 'different', 'different', 'unchecked']);
  assert.deepEqual(pages[0]?.words, [{ kind: 'removed', text: 'Costs $9' }, { kind: 'added', text: 'Costs $99' }]);
  assert.equal(pages[3]?.reason, 'It answered 404, before and after.');
});

await test('tries a page again when its pictures differ, never when it answered with an error', async () => {
  const recorded = await record({ ...defaults, pages: pagesFrom('/settles\n/stumbles'), body: '## Criteria\n\nNone: only the build changes.' });
  assert.deepEqual(recorded.pages.map(({ look }) => look), ['same', 'unchecked']);
  assert.match(recorded.pages[1]?.reason ?? '', /answered 500/);
});

await test('an audio player looks the same on every visit', async () => {
  const recorded = await record({ ...defaults, pages: pagesFrom('/song'), body: '## Criteria\n\nNone: only the build changes.' });
  assert.deepEqual(recorded.pages.map(({ look }) => look), ['same']);
});

const about = (name: string): string => COPIES.replace('Given /', `Given /${name}`);

await test('a run for one of two apps plays the criteria about that app, and no criterion gets lost', async () => {
  const body = `## Criteria\n${[' (app shop)', ' (app admin)', '', ' (app shpo)'].map(about).join('\n')}\n<!-- doubletake: allow-more -->`;
  const idle = { ...defaults, body, base: notStarted, pr: notStarted };
  const admin = await record({ ...idle, body: `## Criteria\n${about(' (app shop)')}`, app: { name: 'admin', all: ['shop', 'admin'] } });
  assert.deepEqual([admin.criteria, overall(admin)], [[], 'pass']);
  const shop = await record({ ...defaults, body, app: { name: 'shop', all: ['shop', 'admin'] } });
  assert.deepEqual(shop.criteria.map(({ n, verdict, reason }) => [n, verdict, reason]), [
    [1, 'pass', null],
    [3, 'unchecked', 'This repository has more than one app, so say which one it is about, such as "Given / (app shop)". The apps are shop, admin.'],
    [4, 'unchecked', 'There is no app "shpo". The apps are shop, admin.'],
  ]);
  const only = await record({ ...idle, body: `## Criteria\n${about(' (app shop)')}` });
  assert.match(only.criteria[0]?.reason ?? '', /the workflow has no "app" input/);
});

await test('nothing starts when there is nothing to play', async () => {
  const idle = { ...defaults, base: notStarted, pr: notStarted };
  assert.equal(overall(await record({ ...idle, body: '## Criteria\n\nNone: only CI changes.' })), 'pass');
  assert.equal(overall(await record({ ...idle, body: 'No list.' })), 'fail');
});
