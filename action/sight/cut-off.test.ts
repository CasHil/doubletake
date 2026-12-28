import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from '../fixture/play.ts';

const DOTS = 'font:16px/20px Arial;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';

await test('text under the three dots is not seen whole, whatever space the box has around it', async () => {
  const cell = (width: number, inside = 'Company Website', more = ''): string => `<table style="table-layout:fixed;width:${width}px;border-collapse:collapse"><tr><td style="${DOTS};padding:8px 16px;border:1px solid;${more}">${inside}</td></tr></table>`;
  const cut = [cell(150), cell(140), cell(150, '<b style="font-weight:400">Company <i style="font-style:normal">Website</i></b>'), cell(180, 'Company Website and more'), `<button style="${DOTS};width:120px;padding:8px 6px">Company Website</button>`, `<div style="${DOTS};width:112px;padding:8px 16px">Company Website</div>`, cell(150, 'Company Website', 'direction:rtl')];
  for (const html of cut) await onHtml(`<h1>Links</h1>${html}`, ({ play }) => assert.rejects(play('see "Company Website"'), /but a part of it is cut off/, html));
  const zoomed = ['zoom:1.1', 'zoom:0.8', 'transform:scale(1.1);transform-origin:0 0', 'transform:scale(3);transform-origin:0 0', 'transform:scale(0.7)'];
  for (const zoom of zoomed) {
    await onHtml(`<h1>Links</h1><div style="${zoom}">${cell(150)}</div>`, ({ play }) => assert.rejects(play('see "Company Website"'), /but a part of it is cut off/, zoom));
    for (const html of [cell(170), `<div style="display:flex;gap:8px"><b>Link:</b><span style="${DOTS};min-width:0;padding:2px 5px">Company Website</span></div>`]) await onHtml(`<h1>Links</h1><div style="${zoom}">${html}</div>`, async ({ play }) => { await assert.doesNotReject(play('see "Company Website"'), `${zoom} ${html}`); });
  }
  const whole = [`<div style="display:inline-block;margin:90px;transform:rotate(-90deg)"><div style="${DOTS};padding:2px 30px">Company Website</div></div>`, `<div style="${DOTS};writing-mode:vertical-rl;padding:2px 30px">Company Website</div>`, cell(170), cell(190, 'Company Website and more'), cell(150, '<div>Company Website</div>'), `<div style="${DOTS};width:112px;padding:8px 16px;overflow:visible">Company Website</div>`, `<div style="${DOTS};width:112px;padding:8px 16px;white-space:normal">Company Website</div>`];
  for (const html of whole) await onHtml(`<h1>Links</h1>${html}`, async ({ play }) => { await assert.doesNotReject(play('see "Company Website"'), html); });
});

await test('only what stands on the line itself makes the three dots', async () => {
  const link = (more: string, width = 'auto'): string => `<a href="#" style="${DOTS};display:inline-block;position:relative;width:${width}">Company Website${more}</a>`;
  const tiny = 'width:1px;height:1px;overflow:hidden;white-space:nowrap';
  const beside = [`<span style="position:absolute;margin:-1px;clip:rect(0,0,0,0);${tiny}"> (opens in a new tab)</span>`, '<span style="position:absolute;opacity:0">tooltip text here</span>', '<span style="position:fixed;opacity:0">tooltip text here</span>', `<span style="display:inline-block;${tiny}">(opens in a new tab)</span>`, '<svg width="10" height="10"><path d="M0 0H90V9"/></svg>'];
  for (const more of beside) await onHtml(`<h1>Links</h1>${link(more)}`, async ({ play }) => { await assert.doesNotReject(play('see "Company Website"'), more); });
  await onHtml(`<h1>Links</h1><div style="${DOTS};width:132px">Company Website<div>and a longer line under it</div></div>`, async ({ play }) => { await play('see "Company Website"'); });
  const along = [' and more', '<span> and more</span>', '<span style="display:contents"> and more</span>', '<b><i> and more</i></b>', '<span style="opacity:0"> and more</span>', '<span style="display:inline-block;width:40px">more</span>', '<img alt="" width="40" height="10">'];
  for (const more of along) await onHtml(`<h1>Links</h1>${link(more, '132px')}`, ({ play }) => assert.rejects(play('see "Company Website"'), /but a part of it is cut off/, more));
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
