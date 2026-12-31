import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { Page } from 'playwright';
import { withBrowser } from '../action/browser/launch.ts';
import { firstPageDemos } from './first-page.ts';
import { build } from './site.ts';

const SITE = 'http://docs.test';
const PHONE = { width: 390, height: 664 };

async function onFirstPage(use: (page: Page) => Promise<void>): Promise<void> {
  const out = mkdtempSync(join(tmpdir(), 'doubletake-gallery-'));
  try {
    build(out);
    await withBrowser(async (browser) => {
      const page = await browser.newPage({ viewport: PHONE });
      await page.route(`${SITE}/**`, async (route) => {
        const path = join(out, new URL(route.request().url()).pathname);
        await (statSync(path, { throwIfNoEntry: false })?.isFile() ? route.fulfill({ path }) : route.fulfill({ status: 404 }));
      });
      await page.goto(`${SITE}/index.html`);
      await use(page);
    });
  } finally {
    rmSync(out, { recursive: true });
  }
}

await test('a phone shows the whole clip and every preview before you scroll, and a preview changes the clip and the criteria', async () => {
  await onFirstPage(async (page) => {
    for (const part of ['.comment:not([hidden])', '.choices']) {
      const box = await page.locator(part).boundingBox();
      assert.ok(box !== null && box.y + box.height <= PHONE.height, part);
    }
    for (const { slug, title } of firstPageDemos.toReversed()) {
      await page.locator(`.choices [value="${slug}"]`).click();
      assert.equal(await page.locator('.comment:visible h2').textContent(), `✅ 1. ${title}: pass`);
      assert.equal(await page.locator('.comment:visible .sides img').getAttribute('src'), `images/${slug}.webp`);
      assert.match(await page.locator('.text .code:visible').allTextContents().then((texts) => texts.join('')), new RegExp(title));
      assert.equal(await page.locator('.choices [aria-pressed="true"]').getAttribute('value'), slug);
    }
  });
});
