import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from '../fixture/play.ts';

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
