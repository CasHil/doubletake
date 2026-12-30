import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { withBrowser } from '../action/browser/launch.ts';
import { build, pages } from './site.ts';

const SITE = 'http://docs.test';
const LAPTOP = { width: 1470, height: 730 };

async function movedByMarking(): Promise<string[]> {
  await document.fonts.ready;
  const list = document.querySelector('aside');
  const links = [...list?.querySelectorAll('a') ?? []];
  for (const link of links) link.removeAttribute('data-here');
  const unmarked = list?.scrollHeight;
  return links.filter((link) => {
    link.setAttribute('data-here', '');
    const moved = list?.scrollHeight !== unmarked;
    link.removeAttribute('data-here');
    return moved;
  }).map((link) => link.textContent);
}

const scrollbarOfList = (): string | undefined => {
  const list = document.querySelector('aside');
  return list === null ? undefined : getComputedStyle(list).scrollbarWidth;
};

await test('marking the section you read moves nothing in the list beside it, and shows no scrollbar', async (t) => {
  const out = mkdtempSync(join(tmpdir(), 'doubletake-on-this-page-'));
  t.after(() => { rmSync(out, { recursive: true }); });
  build(out);
  await withBrowser(async (browser) => {
    const page = await browser.newPage({ viewport: LAPTOP });
    await page.route(`${SITE}/**`, async (route) => {
      const path = join(out, new URL(route.request().url()).pathname);
      await (statSync(path, { throwIfNoEntry: false })?.isFile() ? route.fulfill({ path }) : route.fulfill({ status: 404 }));
    });
    const lists: string[] = [];
    for (const { slug } of pages) {
      await page.goto(`${SITE}/${slug}.html`);
      const scrollbar = await page.evaluate(scrollbarOfList);
      if (scrollbar === undefined) continue;
      lists.push(slug);
      assert.equal(scrollbar, 'none', slug);
      assert.deepEqual(await page.evaluate(movedByMarking), [], slug);
    }
    assert.ok(lists.includes('criteria'));
  });
});
