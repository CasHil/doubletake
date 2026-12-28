import assert from 'node:assert/strict';
import test from 'node:test';
import { CouldNotRun } from '../errors.ts';
import { onHtml, onPage } from '../fixture/play.ts';

await test('"see" waits for what comes late, and no longer than the page loads', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/report"', 'click "Load"', 'see "Slower news"');
    const start = Date.now();
    await assert.rejects(play('see "Missing"'), /isn't on the page/);
    assert.ok(Date.now() - start < 15_000);
  }));

await test('"not see" waits for what goes late', () => onPage(true, ({ play }) => play('go to "/report"', 'click "Load"', 'not see "Old news"')));

const whenLoaded = (then: string): string => `fetch('/slower').then(() => { ${then} })`;
const ADDS = "document.body.insertAdjacentHTML('beforeend', late.innerHTML)";
const late = (html: string, start: string): string => `<template id="late">${html}</template><p id="said"></p>${start}`;

await test('a button, a picture and a drop-down that come late are found', async () => {
  const steps = {
    'click "Share"': `<button onclick="said.textContent = 'Done'">Share</button>`,
    'choose "Tea" from "Drink"': `<select aria-label="Drink" onchange="said.textContent = 'Done'"><option>Water</option><option>Tea</option></select>`,
    'scroll to "Share"': '<h2>Share</h2><p>Done</p>',
    'see picture "hero"': '<p style="height:9px;background:url(data:hero)"></p><p>Done</p>',
  };
  await Promise.all(Object.entries(steps).map(([step, html]) => onHtml(late(html, `<script>${whenLoaded(ADDS)}</script>`), async ({ play }) => { await assert.doesNotReject(play(step, 'see "Done"'), step); })));
  await onHtml(`<select id="drink" aria-label="Drink" onchange="said.textContent = 'Done'"><option>Loading</option></select><p id="said"></p><script>${whenLoaded("drink.innerHTML = '<option>Water</option><option>Tea</option>'")}</script>`, ({ play }) => play('choose "Tea" from "Drink"', 'see "Done"'));
});

const opens = (then: string): string => `<script>clicks = 0</script><p onclick="clicks += 1; ${then}">Search</p>`;

await test('"type" waits for a field that its click brings late, and clicks once', async () => {
  const field = '<input id="box" oninput="said.textContent = clicks + value">';
  await onHtml(late(field, opens(whenLoaded(`${ADDS}; box.focus()`))), ({ play }) => play('type "tea" into "Search"', 'see "1tea"'));
  await onHtml(opens("location.href = '/slow-form'"), ({ play }) => play('type "tea" into "Search"', 'see "tea"'));
});

await test('a choice that opens a slow page is made once, and waited for', () =>
  onHtml(`<select aria-label="Report" onchange="location.href = '/slow-report'"><option>None</option><option>May</option></select>`, async ({ page, play }) => {
    const asked: string[] = [];
    page.on('request', (request) => { if (request.isNavigationRequest()) asked.push(request.url()); });
    await play('choose "May" from "Report"', 'see "Your report"');
    assert.equal(asked.length, 1);
  }));

await test('a page that stays blank while it loads is not called empty', () =>
  onPage(true, ({ play }) => play('go to "/blank-at-first"', 'see "Slower news"')));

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
    await assert.rejects(play('click "Save"'), /it is disabled/);
    assert.ok(Date.now() - start < 9000);
  }));

await test('a step that fails on a page that never stops loading takes about 30 seconds', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/busy"');
    const start = Date.now();
    await assert.rejects(play('choose "Tea" from "Nope"'), /Nothing on the page says "Nope"/);
    assert.ok(Date.now() - start < 35_000);
  }));
