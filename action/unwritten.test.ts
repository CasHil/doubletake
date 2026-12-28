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

await test('"see" and "not see" go by what a text area holds now', () =>
  onHtml('<label>Note <textarea placeholder="Rome">Paris</textarea></label>', async ({ play }) => {
    await play('see "Paris"', 'type "Oslo" into "Note"', 'see "Oslo"', 'not see "Paris"');
    await assert.rejects(play('not see "Oslo"'), /but a field shows it/);
    await assert.rejects(play('see "Paris"'), /it isn't on the page/);
    await play('type "" into "Note"');
    await assert.rejects(play('see "Rome"'), /it isn't on the page/);
  }));

await test('"not see" also looks at what a field shows', async () => {
  for (const html of ['<input value="Paris">', '<input placeholder="Such as Paris">', '<input type="password" placeholder="Not Paris">', '<select><option>Rome</option><option selected>Paris</option></select>', '<textarea>Rome</textarea><script>document.querySelector("textarea").value = "Paris"</script>']) {
    await onHtml(`<h1>Trip</h1>${html}`, ({ play }) => assert.rejects(play('not see "paris"'), /but a field shows it/, html));
  }
  for (const html of ['<input type="password" value="Paris">', '<input type="password" value="Rome" placeholder="Paris">', '<input type="checkbox" value="Paris">', '<select><option>Rome</option><option>Paris</option></select>', '<input value="Rome" placeholder="Paris">', '<div style="opacity:0"><input value="Paris"></div>', '<textarea>Paris</textarea><script>document.querySelector("textarea").value = "Rome"</script>']) {
    await onHtml(`<h1>Trip</h1>${html}`, async ({ play }) => { await assert.doesNotReject(play('not see "Paris"'), html); });
  }
  await onHtml('<h1>Trip</h1><input value="do need a résumé"><textarea></textarea><script>document.querySelector("textarea").value = "not especially"</script>', async ({ play }) => {
    await play('not see "done"', 'not see "resume"');
    await assert.rejects(play('see "notes"'), /it isn't on the page/);
    for (const said of ['not see "DO NEED"', 'not see "need  a"']) await assert.rejects(play(said), /but a field shows it/, said);
  });
  await onHtml('<input value="Don’t stop…">', ({ play }) => assert.rejects(play('not see "don\'t stop..."'), /but a field shows it/));
  await onHtml('<input type="date" value="2026-12-31">', ({ play }) => play('not see "2026-12-31"'));
});
