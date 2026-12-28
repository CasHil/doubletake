import assert from 'node:assert/strict';
import test from 'node:test';
import type { Page } from 'playwright';
import { onHtml } from './fixture/play.ts';

const scrolled = (page: Page): Promise<number> => page.evaluate(() => scrollY);

await test('"see" leaves the page where it is when the text is in view, and scrolls to it when it is not', async () => {
  for (const [html, moves] of [
    ['<p style="margin-top:600px">Returns</p>', false],
    ['<p style="margin-top:710px">Returns</p>', true],
    ['<p style="margin-top:3000px">Returns</p>', true],
    ['<p style="margin-top:600px">Returns</p><div style="position:fixed;bottom:0;width:100%;height:200px;background:white">Cookies</div>', true],
  ] as const) await onHtml(`${html}<p style="height:3000px"></p>`, async ({ page, play }) => {
    await play('see "Returns"');
    assert.equal(await scrolled(page) > 0, moves, html);
  });
});

await test('a message that a visitor saw for a second is seen, and one that never came is not', () =>
  onHtml('<button onclick="note.innerHTML = `<b>Saved</b>`; setTimeout(() => { note.innerHTML = ``; }, 1000)">Save</button><p id="note"></p>', async ({ play }) => {
    await play('click "Save"', 'see "Saved"', 'not see "Saved"');
    await assert.rejects(play('see "Saved"'), /isn't on the page/);
  }));

const leaves = (top: number, when: string): string => `<p style="margin-top:${top}px"><b id="note">Saved</b></p><p style="height:3000px"></p><script>${when}</script>`;

await test('a message that goes while the clip looks at it is seen, but not one that goes when the page scrolls to it', async () => {
  await onHtml(leaves(100, 'const still = note.getBoundingClientRect; note.getBoundingClientRect = function () { setTimeout(() => note.remove(), 40); return still.call(this); }'), ({ play }) => play('see "Saved"'));
  await onHtml(leaves(3000, 'onscroll = () => { note.remove(); }'), ({ play }) => assert.rejects(play('see "Saved"'), /but it was gone again/));
});

await test('"scroll to" goes to a heading before a link with the same name, and to the link when no heading has it', async () => {
  const outline = '<nav style="position:fixed;top:0">Harvest <a href="#soil">Harvest</a></nav>';
  for (const [title, moves] of [['Harvest', true], ['Harvest time', false]] as const) await onHtml(`${outline}<h2 style="margin:3000px 0">${title}</h2>`, async ({ page, play }) => {
    await play('scroll to "Harvest"');
    assert.equal(await scrolled(page) > 2000, moves, title);
  });
});
