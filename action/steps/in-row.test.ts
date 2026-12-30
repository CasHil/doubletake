import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from '../fixture/play.ts';
import { areaOf, framesInRow, whyNoRow } from './row.ts';

const ITEMS = '<ul><li>Bob <b>Paid</b></li><li>Anna <b>Open</b> <iframe srcdoc="<p>Late</p><iframe></iframe>"></iframe></li></ul><b>Paid</b>';

await test('a search in a row finds what is in that row, and the frames in it', () =>
  onHtml(ITEMS, async ({ page }) => {
    const area = await areaOf(page, 'Anna');
    assert.ok(area);
    assert.deepEqual(await area.locator('b').allInnerTexts(), ['Open']);
    assert.equal(await area.getByText('Paid').count(), 0);
    assert.equal((await framesInRow(page)).length, 2);
    assert.equal(await (await areaOf(page, 'Bob'))?.getByText('Paid').count(), 1);
    assert.deepEqual(await framesInRow(page), []);
    assert.equal(await (await areaOf(page, undefined))?.getByText('Paid').count(), 2);
  }));

const REASONS: [html: string, why: RegExp | null][] = [
  ['<ul><li>Anna</li></ul>', null],
  ['<ul><li>Bob</li></ul>', /^No row or card says "Anna"\.$/],
  ['<ul><li>Anna</li><li>Anna</li></ul>', /^2 rows or cards say "Anna", so it isn't clear which one is meant/],
  ['<h1>Anna</h1>', /^"Anna" is on the page, but not in something that Doubletake sees as a row or card\.$/],
  ['<dl><dt>Anna</dt><dd>Open</dd><dt>Bob</dt><dd>Paid</dd></dl>', /not in something that Doubletake sees as a row/],
  ['<section><div>Anna</div><div>Open</div></section><section><div>Bob</div><div>Paid</div></section>', /^It isn't clear where the row or card with "Anna" ends\. Give it a role/],
];

await test('a row that cannot be searched has a reason', async () => {
  await Promise.all(REASONS.map(([html, why]) => onHtml(html, async ({ page }) => {
    const reason = await whyNoRow(page, 'Anna');
    if (why === null) assert.equal(reason, null);
    else assert.match(reason ?? '', why);
  })));
});
