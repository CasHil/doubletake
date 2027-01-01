import assert from 'node:assert/strict';
import test from 'node:test';
import type { Page } from 'playwright';
import { onHtml } from '../fixture/play.ts';
import { showCursor } from '../film/overlay.ts';
import { scrollLess } from './steps.ts';

const scrolled = (page: Page): Promise<number> => page.evaluate(() => scrollY);

const bar = (height: number): string => `<div style="position:fixed;bottom:0;left:0;width:100%;height:${height}px;background:white">Cookies</div>`;
const fade = '<div style="position:fixed;bottom:0;left:0;width:100%;height:120px;pointer-events:none;background:linear-gradient(transparent, white 40%)"></div>';
const frame = (inside: string): string => `<iframe style="display:block;margin-top:450px;width:500px;height:150px;border:0" srcdoc="${inside}"></iframe>`;
const inShadow = (html: string, light = 'Returns'): string => `<x-box style="display:block;margin-top:600px">${light}</x-box><script>document.querySelector('x-box').attachShadow({ mode: 'open' }).innerHTML = '${html}'</script>`;
const scroller = (top: number): string => `<section style="height:400px"><div style="height:200px;overflow:auto"><p style="margin-top:${top}px;font:60px/1 serif">Returns</p><p style="height:900px"></p></div></section>`;

const withNeighbours = [
  '<div>Returns</div><div>Terms</div>',
  '<ul><li>Returns</li><li>Terms</li></ul>',
  '<table><tr><td>Returns</td><td>Terms</td></tr><tr><td>Costs</td><td>Time</td></tr></table>',
  '<button style="display:block">Returns</button><button style="display:block">Terms</button>',
  '<p style="margin:0;font-size:9px"><b>Returns</b><i>Terms</i></p><p style="margin:0">Costs</p>',
  '<nav><a href="#">Costs</a><a href="#">Returns</a><a href="#">Terms</a></nav>',
].flatMap((html) => [500, 500.6].map((top) => `<section style="padding-top:${top}px">${html}</section>`));

await test('"see" leaves the page where it is when all of the text is in view, and scrolls to it when it is not', async () => {
  for (const [html, moves] of [
    ['<p style="margin-top:600px">Returns</p>', false],
    ['<p style="margin-top:710px">Returns</p>', true],
    ['<p style="margin-top:3000px">Returns</p>', true],
    [`<p style="margin-top:600px">Returns</p>${bar(60)}`, false],
    [`<p style="margin-top:600px">Returns</p>${bar(200)}`, true],
    [`<p style="margin-top:540px;font:60px/1 serif">Returns</p>${bar(145)}`, true],
    [`<p style="margin-top:640px">Returns</p>${bar(120).replace('style="', 'style="pointer-events:none;')}`, true],
    [`<p style="margin-top:640px">Returns</p>${fade}`, true],
    [`<p style="margin-top:500px">Returns</p>${fade}`, false],
    [`<style>body::after { content: 'Cookies'; position: fixed; bottom: 0; left: 0; width: 100%; height: 120px; background: white }</style><p style="margin-top:640px">Returns</p>`, true],
    [frame("<p style='margin-top:20px'>Returns</p>"), false],
    [`${frame("<p style='margin-top:20px'>Returns</p>")}${bar(60)}`, false],
    [`${frame("<p style='margin-top:80px'>Returns</p>")}${bar(200)}`, true],
    [inShadow('<p>Returns</p>'), false],
    [inShadow('<div><slot></slot></div>'), false],
    [inShadow('<p style="pointer-events:none">Returns</p>'), false],
    [inShadow(`<p>Returns</p>${bar(200)}`), true],
    [`${inShadow('<p>Returns</p>')}${bar(200)}`, true],
    [`<p style="margin-top:600px">Returns</p>${inShadow('<b style="position:fixed;bottom:0;left:0;width:100%;height:200px;background:white">Cookies</b>', '')}`, true],
    ...withNeighbours.map((neighbours) => [neighbours, false] as const),
    ['<div style="opacity:0.8"><p style="margin-top:500px">Returns</p></div>', true],
    ['<h1 style="margin:500px 0 0;font:60px/1 serif">Returns</h1><h1 style="margin:0;font:60px/1 serif">Terms</h1>', true],
    [scroller(110), false],
    [scroller(170), true],
    [scroller(600), true],
  ] as const) await onHtml(`${html}<p style="height:3000px"></p>`, async ({ page, play }) => {
    if (html.includes('<iframe')) await page.frameLocator('iframe').getByText('Returns').waitFor();
    await play('see "Returns"');
    assert.equal(await page.evaluate(() => scrollY + (document.querySelector('div')?.scrollTop ?? 0)) > 0, moves, html);
  });
});

const leaves = (top: number, when: string): string => `<p style="margin-top:${top}px"><b id="note">Saved</b></p><p style="height:3000px"></p><script>${when}</script>`;

await test('a message that goes while the clip looks at it is seen, but not one that goes when the page scrolls to it', async () => {
  for (const goes of ['note.remove()', 'note.hidden = true', 'note.parentElement.remove()']) {
    await onHtml(leaves(100, `const { disconnect } = IntersectionObserver.prototype; IntersectionObserver.prototype.disconnect = function () { disconnect.call(this); setTimeout(() => ${goes}); }`), async ({ page, spots, play }) => {
      const box = await page.getByText('Saved').boundingBox();
      await play('see "Saved"');
      assert.deepEqual(spots, [box], goes);
    });
  }
  for (const goes of ['note.remove()', 'note.textContent = ""', 'note.hidden = true', 'note.style.visibility = "hidden"', 'note.parentElement.style.opacity = 0']) {
    await onHtml(leaves(3000, `onscroll = () => { ${goes}; }`), ({ play }) => assert.rejects(play('see "Saved"'), /but it was gone again/, goes));
  }
  const hidesOnFirstLook = 'const { disconnect } = IntersectionObserver.prototype; IntersectionObserver.prototype.disconnect = function () { disconnect.call(this); note.hidden = true; };';
  await onHtml(leaves(3000, hidesOnFirstLook), ({ play }) => assert.rejects(play('see "Saved"'), /but it was gone again/));
  await onHtml('<p style="margin-top:3000px"><b id="note" style="display:contents">Saved</b></p>', ({ play }) => play('see "Saved"'));
  await onHtml('<img id="note" style="display:block;margin-top:3000px" src="/hero-new.svg"><script>onscroll = () => { note.hidden = true; note.style.display = "none"; }</script>', ({ play }) => assert.rejects(play('see picture "hero-new"'), /a picture named "hero-new", but it was gone again/));
});

await test('"scroll to" goes to a heading before a link with the same name, and to the link when no heading has it', async () => {
  await onHtml('<h2>About our pricing</h2><p style="height:3000px"></p><a href="#">Pricing →</a>', async ({ page, play }) => {
    for (const name of ['pricing', 'Pricing']) {
      await page.evaluate(() => { scrollTo(0, 0); });
      await play(`scroll to "${name}"`);
      assert.ok(await scrolled(page) > 2000, name);
    }
  });
  const outline = '<nav style="position:fixed;top:0">Harvest <a href="#soil">Harvest</a></nav>';
  for (const [title, moves] of [['Harvest', true], ['Harvest time', false]] as const) await onHtml(`${outline}<h2 style="margin:3000px 0">${title}</h2>`, async ({ page, play }) => {
    await play('scroll to "Harvest"');
    assert.equal(await scrolled(page) > 2000, moves, title);
  });
});

await test('the pointer and the ring that the clip draws do not count as something over the text', async () => {
  await onHtml('<b style="display:block;margin-top:500px;width:200px">Returns</b><p style="height:3000px"></p>', async ({ page, play }) => {
    await play('see "Returns"', 'see "Returns"');
    assert.equal(await scrolled(page), 0, 'the ring');
    await page.waitForTimeout(1600);
    const { x, y } = await page.getByText('Returns').boundingBox() ?? assert.fail();
    await page.mouse.move(x + 20, y + 5);
    await play('see "Returns"');
    assert.equal(await scrolled(page), 0, 'the pointer');
  });
});

await test('the pointer and the ring stay in the clip when the text is out of view', async () => {
  await onHtml('<p style="margin-top:3000px">Returns</p>', async ({ page, play }) => {
    await showCursor(page);
    await page.evaluate(() => {
      const show = window.doubletakeOverlay?.show;
      if (window.doubletakeOverlay) window.doubletakeOverlay.show = (shown) => { document.title = 'hidden'; show?.(shown); };
    });
    await play('see "Returns"');
    assert.notEqual(await page.title(), 'hidden');
  });
});

await test('a demo video only scrolls to a button that is out of view', async () => {
  for (const [top, less, moves] of [[550, true, false], [3000, true, true], [550, false, true]] as const) {
    await onHtml(`<button style="margin-top:${top}px">Add</button><p style="height:3000px"></p>`, async ({ page, play }) => {
      if (less) scrollLess(page);
      await play('click "Add"');
      assert.equal(await page.evaluate(() => scrollY > 0), moves, `${top} ${less}`);
      await play('scroll to "Add"');
      assert.equal(await page.evaluate(() => scrollY > 0), true, 'a step that says so always scrolls');
    });
  }
});
