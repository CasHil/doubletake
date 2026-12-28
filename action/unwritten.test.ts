import assert from 'node:assert/strict';
import test from 'node:test';
import { isSeen, onHtml } from './fixture/play.ts';

const styled = (rule: string, html = '<p title="Sold out">9 euro</p>'): string => `<style>p::before { ${rule} }</style><h1>Page</h1>${html}`;

await test('text that a stylesheet adds counts, when it is in sight', async () => {
  for (const [rule, text] of [['content: "Sold out"', 'Sold out'], ['content: attr(title)', 'Sold out'], ['content: "Only "', 'Only 9 euro'], [String.raw`content: "Don\'t"`, "Don't"], ['content: "→" / "Sold out"', '→'], ['content: "in (Sold out) " url("/a.svg")', 'in (Sold out)']] as const) await isSeen(styled(rule), text);
  const OUT_OF_SIGHT = ['display: none', 'visibility: hidden', 'opacity: 0', 'position: absolute; left: -9999px', 'position: relative; top: -900px', 'transform: scale(0)', 'scale: 0', 'position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0)', 'font-size: 0', 'display: block; height: 0; overflow: hidden', 'color: transparent', 'clip-path: inset(100%)', 'filter: opacity(0)', 'margin-left: -900px', 'margin-left: 9999px', 'padding-left: 9999px', '-webkit-text-fill-color: transparent', 'display: block; text-indent: -900px'];
  for (const hidden of OUT_OF_SIGHT) await onHtml(styled(`content: "Sold out"; ${hidden}`), ({ play }) => play('not see "Sold out"'));
  for (const html of ['<p hidden>9 euro</p>', '<div style="height:0;overflow:hidden"><p>9 euro</p></div>', '<p style="position:fixed;left:-900px">9 euro</p>']) await onHtml(styled('content: "Sold out"', html), ({ play }) => play('not see "Sold out"'));
  for (const notWritten of ['url("/i/sold-out.svg")', 'image-set("/i/sold-out.png" 1x, "/i/sold-out.png" 2x)', '"→" / "In" "sold-out"']) await onHtml(styled(`content: ${notWritten}`), ({ play }) => play('not see "sold-out"'));
  for (const drawnBare of ['<input>', '<img alt="" width="50" height="50">', '<select></select>']) await onHtml(styled('content: "Sold out"', drawnBare).replace('p::before', 'input::before, img::before, select::before'), ({ play }) => play('not see "Sold out"'));
  await onHtml(styled('content: "Sold out"', '<p style="height:18px;overflow:hidden;width:60px">9 euro and more</p>'), ({ play }) => assert.rejects(play('not see "Sold out"'), /on the page/));
  await onHtml(styled('content: "Sold out"', '<p style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:60px">9 euro and more</p>'), ({ play }) => assert.rejects(play('see "Sold out"'), /a part of it is cut off/));
  await onHtml(styled('content: "x"', '<div style="white-space:nowrap;overflow:hidden;width:60px">9 euro and more <p style="display:inline"></p></div>'), ({ play }) => play('not see "x"'));
  await onHtml(styled('content: "x"', '<p style="overflow:hidden;width:60px;white-space:nowrap">9 euro and more</p>').replace('p::before', 'p::after'), ({ play }) => play('not see "x"'));
  await onHtml(styled('content: "Sold\\A out"'), ({ play }) => play('see "Sold out"'));
  await onHtml('<style>button::after { content: "Saved" }</style><button><span style="opacity:0">Save</span></button>', ({ play }) => assert.rejects(play('not see "Save"'), /on the page/));
  await onHtml('<style>input::before { content: "On" }</style><h1>Page</h1><input type="checkbox">', ({ play }) => assert.rejects(play('not see "On"'), /on the page/));
  await onHtml(styled('content: "→ "', '<p>Tea <span style="opacity:0">Sold out</span></p>'), ({ play }) => play('see "Tea"', 'not see "Sold out"'));
});

await test('text that a stylesheet adds and moves by a little counts, and by a lot does not', async () => {
  for (const usual of ['letter-spacing: -0.01em', 'letter-spacing: -0.05em; font-size: 90px', 'letter-spacing: 2px', 'margin-right: -4px', 'margin: -1px', 'display: block; padding-left: 2em; text-indent: -2em']) await isSeen(styled(`content: "Sold out"; ${usual}`), 'Sold out');
  await isSeen(styled('content: "→ "', '<ul style="padding-left:3em;text-indent:-3em;letter-spacing:-.02em"><li><p>Tea</p></li></ul>'), '→ Tea');
  for (const far of ['letter-spacing: -1em', 'margin-left: -90px', 'display: block; text-indent: -90px']) await onHtml(styled(`content: "Sold out"; ${far}`), ({ play }) => play('not see "Sold out"'));
});
