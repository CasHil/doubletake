import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from './fixture/play.ts';

const DOTS = 'font:16px/20px Arial;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';

await test('text under the three dots is not seen whole, whatever space the box has around it', async () => {
  const cell = (width: number, inside = 'Company Website', more = ''): string => `<table style="table-layout:fixed;width:${width}px;border-collapse:collapse"><tr><td style="${DOTS};padding:8px 16px;border:1px solid;${more}">${inside}</td></tr></table>`;
  const cut = [cell(150), cell(140), cell(150, '<b style="font-weight:400">Company <i style="font-style:normal">Website</i></b>'), cell(180, 'Company Website and more'), `<button style="${DOTS};width:120px;padding:8px 6px">Company Website</button>`, `<div style="${DOTS};width:112px;padding:8px 16px">Company Website</div>`, cell(150, 'Company Website', 'direction:rtl')];
  for (const html of cut) await onHtml(`<h1>Links</h1>${html}`, ({ play }) => assert.rejects(play('see "Company Website"'), /but a part of it is cut off/, html));
  const whole = [cell(170), cell(190, 'Company Website and more'), cell(150, '<div>Company Website</div>'), `<div style="${DOTS};width:112px;padding:8px 16px;overflow:visible">Company Website</div>`, `<div style="${DOTS};width:112px;padding:8px 16px;white-space:normal">Company Website</div>`];
  for (const html of whole) await onHtml(`<h1>Links</h1>${html}`, async ({ play }) => { await assert.doesNotReject(play('see "Company Website"'), html); });
});

await test('text that its box cuts off is not seen whole, and "not see" still finds it', async () => {
  const cell = 'width:60px;overflow:hidden;white-space:nowrap';
  const inside = ['<button style="overflow:hidden">Company Website</button>', '<span style="display:inline-block;overflow:hidden">Company Website</span>', '<p style="width:300px;overflow:hidden">Company Website</p>', '<div style="width:300px;overflow:hidden"><b style="display:block;overflow:clip">Company Website</b></div>'];
  for (const html of [`<div style="${cell}">Company Website</div>`, `<div style="${cell};text-overflow:ellipsis">Company Website</div>`, '<p style="height:20px;width:80px;line-height:20px;overflow:hidden">Company Website</p>', `<div style="${cell}"><span>Company </span><b>Website</b></div>`, ...inside.map((child) => `<div style="${cell}">${child}</div>`)]) {
    await onHtml(`<h1>Links</h1>${html}`, async ({ play }) => {
      await assert.rejects(play('see "Company Website"'), /but a part of it is cut off/, html);
      await play('see "Comp"');
      await assert.rejects(play('not see "Company Website"'), /but it is on the page/, html);
    });
  }
  const whole = [`<div style="${cell.replace('hidden', 'auto')}">${inside[0]}</div>`, `<div style="${cell}"><div style="overflow:auto">${inside[0]}</div></div>`, `<div style="${cell.replace('60px', '300px')}">${inside[0]}</div>`, `<div style="${cell}">Company Website</div><p>Company Website</p>`, `<div style="${cell.replace('hidden', 'auto')}">Company Website</div>`, `<div style="${cell}"><p style="position:absolute;top:90px;left:20px">Company Website</p></div>`, '<p style="height:12px;overflow:hidden;width:300px">Company Website</p>', '<button style="overflow:hidden">Company <b>Website</b></button>', '<p style="width:80px">Company Website</p>'];
  for (const html of whole) await onHtml(`<h1>Links</h1>${html}`, async ({ play }) => { await assert.doesNotReject(play('see "Company Website"'), html); });
});
