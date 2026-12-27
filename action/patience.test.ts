import assert from 'node:assert/strict';
import test from 'node:test';
import { CouldNotRun } from './errors.ts';
import { onPage } from './fixture/play.ts';

await test('a step waits for as long as the page is still loading, and not longer', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/report"', 'click "Load"', 'not see "Old news"', 'click "Load"', 'see "Slower news"');
    const start = Date.now();
    await assert.rejects(play('see "Missing"'), /isn't on the page/);
    assert.ok(Date.now() - start < 15_000);
  }));

await test('a click on a link or a form waits for the slow page it opens', async () => {
  for (const name of ['Open report', 'Make report']) await onPage(true, ({ play }) => play('go to "/reports"', `click "${name}"`, 'not see "Open report"', 'see "Your report"'));
});

await test('a click waits for a page that is slow to answer and slow to show, and is done only once', () =>
  onPage(true, async ({ page, play }) => {
    const asked: string[] = [];
    page.on('request', (request) => { if (request.isNavigationRequest()) asked.push(new URL(request.url()).pathname); });
    await play('go to "/busy-reports"', 'click "Open report"', 'see "Your report"');
    assert.deepEqual(asked, ['/busy-reports', '/slow-twice']);
  }));

await test('a click on a page that never finishes loading could not run, after 30 seconds in all', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/busy-reports"');
    const start = Date.now();
    await assert.rejects(play('click "Open archive"'), (error) => error instanceof CouldNotRun && error.message.includes('still loading after 30 seconds'));
    assert.ok(Date.now() - start < 35_000);
  }));

await test('a button or field that is off while the page loads is used once it is on', async () => {
  await onPage(true, ({ play }) => play('go to "/off-at-first"', 'click "Save"', 'see "Saved"'));
  await onPage(true, ({ play }) => play('go to "/off-at-first"', 'type "Bo" into "Name"', 'see "Hello Bo"'));
});

await test('a button that stays off fails after the usual 5 seconds on a page that has loaded', () =>
  onPage(true, async ({ page, play }) => {
    await page.setContent('<button disabled>Save</button>');
    const start = Date.now();
    await assert.rejects(play('click "Save"'), /Timeout 5000ms/);
    assert.ok(Date.now() - start < 9000);
  }));

await test('a step that fails on a page that never stops loading takes about 30 seconds', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/busy"');
    const start = Date.now();
    await assert.rejects(play('choose "Tea" from "Nope"'), /Nothing on the page says "Nope"/);
    assert.ok(Date.now() - start < 35_000);
  }));
