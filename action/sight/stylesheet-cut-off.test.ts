import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from '../fixture/play.ts';

const LINE = 'overflow:hidden;width:60px;white-space:nowrap';

await test('text that a stylesheet adds in a box that cuts it off', async () => {
  const before = { css: 'p::before, span::before { content: "Sold out" }', found: true };
  const after = { css: 'p::after, span::after { content: "Sold out" }', found: false };
  const ROOMY = ['<p style="overflow:hidden;width:200.6px">9 euro</p>', '<p style="font: 40px/1 sans-serif; overflow: hidden">9 euro</p>', '<div style="overflow:hidden"><p>9 euro</p></div>', `<div style="overflow:auto;width:60px;white-space:nowrap"><p>9 euro and more</p></div>`, `<div style="overflow:hidden;height:60px"><p style="margin:0">9 euro</p><div>and more</div><div>and more</div></div>`, `<div style="${LINE}"><p style="position:fixed;top:0;left:0">9 euro and more</p></div>`];
  const CUT = ['<p style="overflow:hidden;height:60px;writing-mode:vertical-rl;white-space:nowrap">9 euro and more</p>', '<p style="overflow:hidden;height:20px;width:90px">9 euro and more and more</p>', `<div style="${LINE}">9 <span>euro and more</span></div>`, `<p style="${LINE}">9 euro and more</p>`, `<p style="${LINE};text-overflow:ellipsis">9 euro and more</p>`, `<div style="${LINE}"><p>9 euro and more</p></div>`, `<div style="${LINE}"><section><p>9 euro and more</p></section></div>`, `<div style="${LINE};text-overflow:ellipsis"><span>9 euro and more</span></div>`, `<div style="${LINE}"> <b><span>9 euro and more</span></b></div>`, '<div style="overflow:hidden;height:40px;width:90px"><p style="margin:0">9 euro and more and more and more</p></div>'];
  const START_IS_CUT = ['<div style="overflow:hidden;height:60px"><p style="margin-top:-30px">9 euro<br>and more<br>and more</p></div>', `<div style="overflow:hidden;height:40px">9 euro<br><br><br><br><p>and more</p></div>`, `<div style="${LINE}">9 euro and more <span>and more</span></div>`, `<div style="${LINE}"><p style="margin-left:-30px">9 euro and more</p></div>`, `<div style="${LINE};direction:rtl"><p>9 euro and more</p></div>`, `<div style="${LINE};text-align:right"><p>9 euro and more</p></div>`];
  await Promise.all([before, after].map(async ({ css, found }) => {
    const page = (html: string): string => `<style>${css}</style><h1>Page</h1>${html}`;
    for (const html of ROOMY) await onHtml(page(html), ({ play }) => play('see "Sold out"'));
    for (const html of [...CUT, ...START_IS_CUT]) await onHtml(page(html), async ({ play }) => {
      const isFound = found && CUT.includes(html);
      await assert.rejects(play('see "Sold out"'), isFound ? /a part of it is cut off/ : /isn't on the page/, html);
      await (isFound ? assert.rejects(play('not see "Sold out"'), /on the page/, html) : play('not see "Sold out"'));
    });
  }));
});
