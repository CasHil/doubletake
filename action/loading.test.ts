import assert from 'node:assert/strict';
import test from 'node:test';
import { withBrowser } from './browser.ts';
import { saysLoading, untilLoaded } from './loading.ts';

await test('a line that only says that the page is loading counts, and any other line does not', () => {
  for (const line of ['Loading', 'Loading...', 'Loading…', 'Loading your orders…', 'Please wait for our next drop…', 'LOADING..', 'Please wait...', 'Bezig met laden…', 'Laden...', 'Wird geladen…', '読み込み中…']) assert.equal(saysLoading(['Weather', line]), line);
  for (const line of ['Loading docks', 'Loading screens that feel fast', 'Read more...', 'Please wait to be seated', 'Laden', 'Loading a lorry. Then we drive...', 'Uploading...', '']) assert.equal(saysLoading([line]), null, line);
});

await test('a page that is between two pages for a moment is read again', () =>
  withBrowser(async (browser) => {
    const page = await browser.newPage();
    await page.setContent('<p>Loading...</p>');
    await page.evaluate(() => {
      const { body } = document;
      body.remove();
      setTimeout(() => { body.textContent = 'Tea'; document.documentElement.append(body); }, 1000);
    });
    await untilLoaded(page, () => Promise.resolve());
    assert.equal(await page.evaluate(() => document.querySelector('body')?.innerText), 'Tea');
  }));
