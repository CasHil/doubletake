import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { overall, results, type Both } from '../format/results.ts';
import type { StartApp } from './app/start.ts';
import { watchClips } from './fixture/clip.ts';
import { fixture, recordingAt } from './fixture/recording.ts';
import { record } from './record.ts';

const { out, app, defaults } = recordingAt(4392);

const notStarted: StartApp = () => assert.fail('This app should not start.');

const COPIES = '1. Copying is confirmed\n   Given /\n   - When click "Copy"\n   - Then see "Copied"\n';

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

await test('nothing starts when there is nothing to play', async () => {
  const idle = { ...defaults, base: notStarted, pr: notStarted };
  assert.equal(overall(await record({ ...idle, body: '## Criteria\n\nNone: only CI changes.' })), 'pass');
  assert.equal(overall(await record({ ...idle, body: 'No list.' })), 'fail');
});
