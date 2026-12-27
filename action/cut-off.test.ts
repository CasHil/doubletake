import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from './fixture/play.ts';

await test('text that its box cuts off is not seen whole, and "not see" still finds it', async () => {
  const cell = 'width:60px;overflow:hidden;white-space:nowrap';
  for (const html of [`<div style="${cell}">Company Website</div>`, `<div style="${cell};text-overflow:ellipsis">Company Website</div>`, '<p style="height:20px;width:80px;line-height:20px;overflow:hidden">Company Website</p>', `<div style="${cell}"><span>Company </span><b>Website</b></div>`]) {
    await onHtml(`<h1>Links</h1>${html}`, async ({ play }) => {
      await assert.rejects(play('see "Company Website"'), /but a part of it is cut off/, html);
      await play('see "Comp"');
      await assert.rejects(play('not see "Company Website"'), /but it is on the page/, html);
    });
  }
  const whole = [`<div style="${cell}">Company Website</div><p>Company Website</p>`, `<div style="${cell.replace('hidden', 'auto')}">Company Website</div>`, `<div style="${cell}"><p style="position:absolute;top:90px;left:20px">Company Website</p></div>`, '<p style="height:12px;overflow:hidden;width:300px">Company Website</p>', '<button style="overflow:hidden">Company <b>Website</b></button>', '<p style="width:80px">Company Website</p>'];
  for (const html of whole) await onHtml(`<h1>Links</h1>${html}`, async ({ play }) => { await assert.doesNotReject(play('see "Company Website"'), html); });
});
