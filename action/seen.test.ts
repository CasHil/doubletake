import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml, onPage } from './fixture/play.ts';

const isSeen = async (html: string, text = 'Saved'): Promise<void> => {
  await onHtml(html, ({ play }) => assert.doesNotReject(play(`see "${text}"`), html));
  await onHtml(html, ({ play }) => assert.rejects(play(`not see "${text}"`), /but it is on the page/, html));
};

const onTop = (html: string, how: string): string => `<h1>Cart</h1><div style="opacity:0;transform:translateZ(0);overflow:hidden;width:120px;height:40px">Card${html}</div><script>document.querySelector('#top').${how}()</script>`;

await test('text counts as seen only where a visitor can see it', async () => {
  const unseen = ['<span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)">Saved</span>', '<p style="opacity:0">Saved</p>', '<div style="max-height:0;overflow:hidden"><p>Saved</p></div>', '<p>Sa<span hidden>ved</span></p>', '<div style="overflow:hidden;width:200px"><p style="margin-left:300px;width:90px">Saved</p></div>',
    ...['position:fixed;top:0;left:0;width:300px;transform:translateX(-100%)', 'position:fixed;top:0;right:-300px;width:300px', 'position:absolute;left:-9999px', 'position:fixed;top:100%'].map((style) => `<h1>Shop</h1><aside style="${style}"><p>Saved</p></aside>`),
    '<style>body { overflow-x: hidden }</style><h1>Shop</h1><aside style="position:absolute;top:0;left:100%"><p>Saved</p></aside>'];
  for (const html of unseen) {
    await onHtml(html, async ({ play }) => {
      await assert.rejects(play('see "Saved"'), /isn't on the page/, html);
      await play('not see "Saved"');
    });
  }
  const seen = [
    '<div style="position:fixed;inset:0;overflow:hidden"><div style="height:100%;overflow:auto"><p style="margin-top:3000px">Saved</p></div></div>',
    '<nav style="overflow:hidden;height:20px">Menu<p style="position:absolute;top:60px">Saved</p></nav>',
    '<div style="transform:translateY(0)"><p style="height:2000px">Top</p><p style="position:fixed;bottom:0">Saved</p></div>', '<p style="width:3000px;text-align:right">Saved</p>', '<style>body { direction: rtl }</style><p style="width:3000px;text-align:left">Saved</p>', '<p style="margin-top:3000px">Saved</p>', '<span style="overflow:hidden">Saved</span>', '<p style="text-transform:uppercase">Sa<b>v</b>ed</p>', '<input type="submit" value="Saved">', '<p hidden>Saved</p><p>Saved</p>',
  ];
  for (const html of seen) await onHtml(html, ({ play }) => play('see "Saved"'));
  const slotted = "<x-tab>Saved</x-tab><script>document.querySelector('x-tab').attachShadow({ mode: 'open' }).innerHTML = '<style>:host { display: contents }</style><div><slot></slot></div>'</script>";
  for (const html of ['<h1>Page</h1><div style="display:contents;overflow:hidden">Saved</div>', slotted, '<p style="height:4000px">Top</p><section style="content-visibility:auto"><p>Saved</p></section>', '<p style="height:4000px">Top</p><section style="content-visibility:auto">Saved</section>', onTop('<dialog id="top">Saved</dialog>', 'showModal'), onTop('<p id="top" popover>Saved</p>', 'showPopover'),
    '<textarea>Saved</textarea>', '<select size="3"><option>New</option><option>Saved</option></select>']) await isSeen(html);
  const dated = "<p>Updated <x-time></x-time></p><script>document.querySelector('x-time').attachShadow({ mode: 'open' }).innerHTML = '<b>2 days ago</b>'</script>";
  await isSeen(dated, 'Updated 2 days ago');
  await onHtml('<div style="opacity:0"><p style="display:contents">Saved</p></div>', ({ play }) => play('not see "Saved"'));
});

const fadesIn = (hidden: string, shell = '', above = 2000): string => `<h1>Page</h1><div style="${shell}"><p style="height:${above}px">Top</p><p id="late" style="${hidden}">Prices</p><p style="height:900px">End</p></div>
  <script>new IntersectionObserver(([seen]) => { if (seen.isIntersecting) late.style = 'transition:all .4s .2s'; }, { rootMargin: '-10%' }).observe(late)</script>`;

const LOW_IN_THE_WINDOW = 580;
const FROM_THE_LEFT = 'transform:translateX(-100px)';

await test('text that fades in when a visitor scrolls to it is seen, also in a web component', async () => {
  const late = '<p id="late" style="opacity:0">Prices</p>';
  const inside = fadesIn('opacity:0').replace(late, '<x-box></x-box>').replace('<script>', `<script>const box = document.querySelector('x-box').attachShadow({ mode: 'open' }); box.innerHTML = '${late}'; const late = box.firstChild;`);
  for (const html of [fadesIn('opacity:0'), fadesIn('visibility:hidden'), fadesIn('opacity:0', 'position:fixed;inset:0;overflow:auto'), fadesIn('opacity:0', '', LOW_IN_THE_WINDOW), fadesIn(`opacity:0;${FROM_THE_LEFT}`), fadesIn(FROM_THE_LEFT), inside]) await isSeen(html, 'Prices');
});

await test('text in a frame that fades in when a visitor scrolls to it is seen, also when the frame itself does', async () => {
  const fading = fadesIn('opacity:0').replaceAll('"', '&quot;');
  await isSeen(`<h1>Page</h1><p style="height:1500px">Top</p><iframe srcdoc="${fading}"></iframe>`, 'Prices');
  await isSeen(fadesIn('opacity:0').replace('<p id="late" style="opacity:0">Prices</p>', '<iframe id="late" style="opacity:0" srcdoc="<p>Prices</p>"></iframe>'), 'Prices');
  await onHtml('<h1>Page</h1><p style="height:1500px">Top</p><iframe srcdoc="<p style=\'opacity:0\'>Prices</p>"></iframe>', ({ play }) => play('not see "Prices"'));
});

await test('a page that navigates while looking for faded text is looked at again', () =>
  onHtml('<h1>Page</h1><p style="height:2000px">Top</p><p style="opacity:0">Prices</p><script>setTimeout(() => { location.href = "/pricing" }, 300)</script>', ({ play }) => play('see "Prices"')));

await test('a step looks again when the app opens another page, also while its head still loads', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/leaves"', 'click "Home"', 'see "Welcome back"', 'go to "/leaves"', 'click "Home"');
    await assert.rejects(play('not see "Welcome back"'), /Expected not to see "Welcome back", but it is on the page/);
  }));

await test('text that stays hidden is not seen, and looking for it leaves the page where it was', () =>
  onHtml('<h1>Page</h1><p style="height:2000px">Top</p><p style="opacity:0">Prices</p><div style="overflow:hidden;height:20px"><p style="height:900px">Menu</p><p style="opacity:0">Parked</p></div>', async ({ page, play }) => {
    await page.evaluate(() => { scrollTo(0, 300); });
    await play('not see "Prices"', 'not see "Parked"');
    assert.equal(await page.evaluate(() => scrollY), 300);
    await assert.rejects(play('see "Prices"'), /isn't on the page/);
  }));

await test('text counts however a page breaks it up or capitalizes it', async () => {
  for (const [shown, named] of [['Sa&shy;ved', 'Saved'], ['Sa&#8203;ved', 'Saved'], ['Straße', 'Straße'], ['<span lang="tr">iptal</span>', 'iptal'], ['<span lang="el">Άνοιγμα</span>', 'Άνοιγμα'], ['Café', 'Café']]) await isSeen(`<h1>Shop</h1><p style="text-transform:uppercase">${shown}</p>`, named);
});

const framedText = (style: string): string => `<h1>Page</h1><iframe style="${style}" srcdoc="<p style='margin-top:900px'>Saved</p><iframe srcdoc='<p>Deep</p>'></iframe>"></iframe>`;

await test('text in a frame counts, when the frame is in sight', async () => {
  for (const text of ['Saved', 'Deep']) await isSeen(framedText(''), text);
  for (const hidden of ['display:none', 'opacity:0', 'visibility:hidden', 'position:absolute;left:-9999px', 'position:fixed;top:0;left:0;transform:translateX(-100%)']) {
    await onHtml(framedText(hidden), async ({ play }) => {
      await play('not see "Saved"', 'not see "Deep"');
      await assert.rejects(play('see "Saved"'), /isn't on the page/, hidden);
    });
  }
});

await test('a frame that has not loaded yet does not hold a step up', () =>
  onPage(false, async ({ page, play }) => {
    await play('go to "/lazy-frame"', 'see "Home"', 'not see "Old banner"');
    await assert.rejects(play('see "Welcome"'), /isn't on the page/);
    await page.locator('iframe').scrollIntoViewIfNeeded();
    await play('see "Items"');
  }));

await test('dots and quotes match however they are typed', async () => {
  for (const [shown, named] of [['Loading…', 'Loading...'], ['Loading...', 'Loading…'], ['It’s “done”', 'It\'s “done”'], ['Read more… &gt;&gt;', 'Read more... >>'], ['It’s sa&shy;ved to&#8203;day', "It's saved today"], ['Load&shy;ing now...', 'Loading now...']]) await isSeen(`<p>${shown}</p>`, named);
});

await test('"not see" waits for the text to go, and for text that is still on its way', async () => {
  await onHtml('<p id="row">Assam</p><script>setTimeout(() => row.remove(), 1200)</script>', ({ play }) => play('not see "Assam"'));
  await onHtml('<p id="row"></p><script>setTimeout(() => { row.textContent = "Failed"; }, 900)</script>', async ({ play }) => {
    await assert.rejects(play('not see "Failed"'), /Expected not to see "Failed"/);
  });
});
