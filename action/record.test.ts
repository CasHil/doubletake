import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { overall, results, type Both } from '../format/results.ts';
import { appFrom, type StartApp } from './app/start.ts';
import { withApp } from './fixture/app.ts';
import { watchClips } from './fixture/clip.ts';
import { pagesFrom } from './compare/pages.ts';
import { record } from './record.ts';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-record-'));
process.on('exit', () => { fs.rmSync(out, { recursive: true, force: true }); });

const fixture = (name: string): string => fileURLToPath(new URL(`fixture/${name}`, import.meta.url));

const app = (branch: string, start = 'node server.ts'): StartApp =>
  appFrom({ directory: fixture(branch), build: null, start, port: 4392, ready: { path: '/', loginAllowed: false }, buildTimeout: 5000, startTimeout: 10_000 });

const notStarted: StartApp = () => assert.fail('This app should not start.');

const COPIES = '1. Copying is confirmed\n   Given /\n   - When click "Copy"\n   - Then see "Copied"\n';

const defaults = { sha: 'a'.repeat(40), baseSha: 'b'.repeat(40), preview: null, base: app('base'), pr: app('pr'), setup: null, pages: [], out };

async function filmedTogether({ both }: { both: Both | null }): Promise<void> {
  assert.deepEqual(both, { sideBySide: '1-side-by-side.webp', stacked: '1-stacked.webp' });
  const [sideBySide, stacked] = await watchClips(['1-side-by-side.webp', '1-stacked.webp'].map((file) => path.join(out, file)));
  assert.ok(sideBySide && stacked);
  assert.equal(sideBySide.seconds, stacked.seconds);
  assert.ok(sideBySide.width > sideBySide.height && stacked.height > stacked.width);
  const [red = 0, green = 0] = stacked.last.corner;
  assert.ok(green > red, 'the lower half ends on the verdict of after');
}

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
    [true, true, 'pass'],
    [true, true, 'fail'],
    [undefined, null, 'unchecked'],
  ]);
  assert.deepEqual(recorded.criteria.map(({ end }) => end?.look), [undefined, 'same', 'same', undefined]);
  assert.match(recorded.criteria[3]?.reason ?? '', /Unknown step/);
  assert.deepEqual(fs.readdirSync(out).toSorted(), ['1-side-by-side.webp', '1-stacked.webp', '2-side-by-side.webp', '2-stacked.webp', '3-side-by-side.webp', '3-stacked.webp', 'results.json']);
  assert.deepEqual(results.parse(JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8'))), recorded);
  await Promise.all(recorded.criteria.slice(0, 1).map(filmedTogether));
});

await test('compares how a criterion ends when it holds on both branches, also after a click', async () => {
  const body = `## Criteria
1. The export opens
   Given /far (kept)
   - When click "Export"
   - Then see "Export image"

2. The time runs
   Given /ticks (kept)
   - Then see "Time"`;
  const { criteria } = await record({ ...defaults, body });
  assert.deepEqual(criteria[0]?.end, {
    look: 'different', reason: null, before: '1-end-before.png', after: '1-end-after.png',
    spots: [{ before: '1-end-spot-1-before.png', after: '1-end-spot-1-after.png' }], moreSpots: 0,
  });
  const png = fs.readFileSync(path.join(out, '1-end-after.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 800]);
  assert.deepEqual(criteria.map(({ verdict, before, end }) => [verdict, before?.held, end?.look, end?.reason]), [
    ['pass', true, 'different', null],
    ['pass', true, 'unchecked', 'It kept moving, so the end could not be compared.'],
  ]);
});

await test('a base branch that cannot start leaves the criterion unchecked, with its after take', async () => {
  const recorded = await record({ ...defaults, base: app('base', 'exit 1'), body: `## Criteria\n${COPIES}` });
  const [criterion] = recorded.criteria;
  assert.deepEqual([criterion?.after?.clip, criterion?.both], ['1-after.webp', null]);
  assert.equal(criterion?.verdict, 'unchecked');
  assert.match(criterion?.reason ?? '', /The base branch couldn't run: The start command exited with code 1/);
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
  assert.deepEqual(recorded.pages[1], { path: '/pricing', options: { phone: true, locale: 'nl' }, look: 'different', reason: null, before: 'page-2-before.png', after: 'page-2-after.png', spots: [{ before: 'page-2-spot-1-before.png', after: 'page-2-spot-1-after.png', clip: 'page-2-spot-1.webp' }], moreSpots: 0, words: [{ kind: 'removed', text: 'Not found' }, { kind: 'added', text: 'Prices' }] });
  assert.match(recorded.pages[2]?.reason ?? '', /different on every visit/);
  assert.match(recorded.pages[3]?.reason ?? '', /answered 500/);
  assert.equal(overall(recorded), 'unchecked');
  assert.equal(overall({ ...recorded, pages: [] }), 'pass');
});

await test('compares the rest of a page that has a part which changes on every visit, and says so', async () => {
  const recorded = await record({ ...defaults, pages: pagesFrom('/updated\n/updated-alone\n/updated-lower\n/updated-length'), body: '## Criteria\n\nNone: only the build changes.' });
  const [changed, alone, lower, length] = recorded.pages;
  assert.deepEqual([changed?.look, changed?.spots.length, changed?.words, alone?.look, lower?.look, length?.look], ['different', 1, [], 'same', 'different', 'same']);
  const reason = 'A part of it looks different on every visit, so that part was not compared.';
  assert.deepEqual(recorded.pages.map((page) => [page.reason, page.after !== null]), [[`${reason} It is grey in the pictures.`, true], [reason, false], [`${reason} It is grey in the pictures.`, true], [reason, false]]);
  assert.equal(overall({ ...recorded, pages: alone ? [alone] : [] }), 'unchecked');
});

await test('waits for a chart that is still growing', async () => {
  const { pages } = await record({ ...defaults, pages: pagesFrom('/chart'), body: '## Criteria\n\nNone: only the build changes.' });
  assert.deepEqual(pages.map(({ look, reason }) => [look, reason]), [['same', null]]);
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
  assert.deepEqual(pages[0]?.words, [{ kind: 'removed', text: 'Costs $9, order …' }, { kind: 'added', text: 'Costs $99, order …' }]);
  assert.equal(pages[3]?.reason, 'It answered 404, before and after.');
});

await test('a page is compared once it stopped saying that it loads, and is unchecked when it never does', async () => {
  const { pages } = await record({ ...defaults, pages: pagesFrom('/slow-start\n/never-ready\n/drawer\n/shop'), body: '## Criteria\n\nNone: only the build changes.' });
  assert.deepEqual(pages.map(({ look, reason }) => [look, reason]), [['different', null], ['unchecked', 'It still said "Loading..." after 15 seconds, so it could not be compared.'], ['different', null], ['different', null]]);
  assert.deepEqual(pages[0]?.words, [{ kind: 'removed', text: 'Assam' }, { kind: 'added', text: 'Oolong' }]);
  for (const page of pages.slice(2)) assert.deepEqual(page.words, [{ kind: 'removed', text: 'Costs $9' }, { kind: 'added', text: 'Costs $99' }]);
});

await test('a page that goes to another site is unchecked, in the list and in a criterion, and one that goes elsewhere in the app is fine', () =>
  withApp(true, async (other) => {
    const [away, late] = [`/away?to=${other}/`, `/session?to=${other}/`];
    const recorded = await record({ ...defaults, pages: pagesFrom(`${away}\n/away?to=/song\n${late}`), body: `## Criteria\n1. Away\n   Given ${away} (kept)\n   - see "Share"\n\n2. Inside\n   Given /away?to=/song (kept)\n   - see "Listen"` });
    const wentAway = `went to ${new URL(other).host}, which isn't the app.`;
    assert.deepEqual(recorded.pages.map((page) => [page.look, page.reason]), [['unchecked', `${away} ${wentAway}`], ['same', null], ['unchecked', `${late} ${wentAway}`]]);
    assert.deepEqual(recorded.criteria.map(({ verdict, after }) => [verdict, after?.error]), [['unchecked', `${away} ${wentAway}`], ['pass', null]]);
  }));

await test('a request that the app drops does not hold up the picture', async () => {
  const start = Date.now();
  const [page] = (await record({ ...defaults, pages: pagesFrom('/cut-off'), body: '## Criteria\n\nNone: only the build changes.' })).pages;
  assert.equal(page?.look, 'same');
  assert.ok(Date.now() - start < 25_000, `it took ${Date.now() - start} ms`);
});

await test('what a criterion adds does not show up as a changed page', async () => {
  const recorded = await record({ ...defaults, pages: pagesFrom('/items'), body: '## Criteria\n1. Adding works\n   Given /items/add (kept)\n   - see "Added"' });
  assert.deepEqual([recorded.criteria[0]?.verdict, recorded.pages[0]?.look], ['pass', 'same']);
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

await test('nothing starts when there is nothing to play', async () => {
  const idle = { ...defaults, base: notStarted, pr: notStarted };
  assert.equal(overall(await record({ ...idle, body: '## Criteria\n\nNone: only CI changes.' })), 'pass');
  assert.equal(overall(await record({ ...idle, body: 'No list.' })), 'fail');
});
