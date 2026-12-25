import test from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { parseStep } from '../format/criteria.ts';
import { withBrowser } from './browser.ts';
import { CouldNotRun } from './errors.ts';
import { withApp } from './fixture/app.ts';
import { showCursor } from './overlay.ts';
import { open } from './page.ts';
import { runStep } from './steps.ts';

interface Player {
  page: Page;
  play: (...sources: string[]) => Promise<void>;
}

const onPage = (changed: boolean, use: (player: Player) => Promise<void>): Promise<void> =>
  withApp(changed, (origin) => withBrowser(async (browser) => {
    const page = await browser.newPage();
    await open(page, origin, '/');
    const play = async (...sources: string[]): Promise<void> => {
      for (const source of sources) {
        const step = parseStep(source);
        assert.ok(!('error' in step));
        await runStep(page, step, origin);
      }
    };
    await use({ page, play });
  }));

await test('every step plays on a page where it holds', () =>
  onPage(true, async ({ play }) => {
    await play('click "Copy"', 'see "Copied"', 'hover "Copy"', 'not see "Missing"', 'see picture "hero-new"');
    await play('type "shoes" into "Search"', 'press "Enter"', 'see "Results for shoes"', 'scroll to "Get in touch"', 'wait 10ms');
    await play('go to "/pricing"', 'see "Prices"');
  }));

await test('a step that does not hold says what is missing', () =>
  onPage(false, async ({ play }) => {
    await assert.rejects(play('see "Copied"'), /Expected to see "Copied", but it isn't on the page/);
    await assert.rejects(play('not see "Copy"'), /Expected not to see "Copy"/);
    await assert.rejects(play('see picture "hero-new"'), /no visible picture/);
    await assert.rejects(play('click "Buy"'), /Nothing on the page says "Buy"/);
  }));

await test('"go to" stays in the app, whatever the pull request says', () =>
  onPage(true, async ({ page, play }) => {
    const before = page.url();
    for (const path of ['https://example.com', '//example.com', '/\\example.com']) {
      await assert.rejects(play(`go to "${path}"`), /outside the app/);
    }
    assert.equal(page.url(), before);
  }));

await test('a page that errors, stays empty or refuses the connection could not run', () =>
  onPage(true, async ({ page, play }) => {
    await assert.rejects(play('go to "/broken"'), CouldNotRun);
    await assert.rejects(play('go to "/empty"'), /stayed empty/);
    await assert.rejects(open(page, 'http://127.0.0.1:9', '/'), CouldNotRun);
  }));

await test('pointing out what a step sees leaves the page itself alone', () =>
  onPage(true, async ({ page, play }) => {
    await showCursor(page);
    const heading = page.locator('h1');
    const html = await heading.evaluate((el) => el.outerHTML);
    const plain = await heading.screenshot();
    await play('see "Share this page"');
    assert.equal(await heading.evaluate((el) => el.outerHTML), html);
    await page.waitForTimeout(400);
    assert.notDeepEqual(await heading.screenshot(), plain);
    await page.waitForTimeout(1500);
    assert.deepEqual(await heading.screenshot(), plain);
  }));

await test('the cursor shows once, over the page', () =>
  onPage(true, async ({ page }) => {
    await showCursor(page);
    await showCursor(page);
    assert.equal(await page.evaluate(() => document.querySelectorAll(':popover-open').length), 1);
  }));

await test('the pointer is there while clicking, and gone from what the click changed', () =>
  onPage(true, async ({ page, play }) => {
    const button = page.locator('#copy');
    await button.hover();
    const plain = await button.screenshot();
    await showCursor(page);
    await play('hover "Copy"');
    assert.notDeepEqual(await button.screenshot(), plain);
    await play('click "Copy"');
    await page.waitForTimeout(900);
    assert.deepEqual(await button.screenshot(), plain);
  }));
