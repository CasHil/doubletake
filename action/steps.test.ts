import test from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { parseStep } from '../format/criteria.ts';
import { withBrowser } from './browser.ts';
import { CouldNotRun } from './errors.ts';
import { withApp } from './fixture/app.ts';
import { showCursor } from './overlay.ts';
import { open, watchRequests } from './page.ts';
import { findToPoint, runStep } from './steps.ts';

interface Player {
  page: Page;
  play: (...sources: string[]) => Promise<void>;
}

const onPage = (changed: boolean, use: (player: Player) => Promise<void>): Promise<void> =>
  withApp(changed, (origin) => withBrowser(async (browser) => {
    const page = await browser.newPage();
    watchRequests(page);
    await open(page, origin, '/');
    const play = async (...sources: string[]): Promise<void> => {
      for (const source of sources) {
        const step = parseStep(source);
        assert.ok(!('error' in step));
        await runStep(page, step, origin);
      }
    };
    await use({ page, play });
  }));

await test('every step plays on a page where it holds', () =>
  onPage(true, async ({ play }) => {
    await play('click "Copy"', 'see "Copied"', 'hover "Copy"', 'not see "Missing"', 'see picture "hero-new"');
    await play('type "shoes" into "Search"', 'press "Enter"', 'see "Results for shoes"', 'scroll to "Get in touch"', 'wait 10ms');
    await play('go to "/pricing"', 'see "Prices"');
  }));

await test('a step that does not hold says what is missing', () =>
  onPage(false, async ({ play }) => {
    await assert.rejects(play('see "Copied"'), /Expected to see "Copied", but it isn't on the page/);
    await assert.rejects(play('not see "Copy"'), /Expected not to see "Copy"/);
    await assert.rejects(play('see picture "hero-new"'), /no visible picture/);
    await assert.rejects(play('click "Buy"'), /Nothing on the page says "Buy"/);
  }));

await test('a form is filled in the way a person means it', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/form"', 'type "new" into "Find"', 'type "Ann" into "Your name"', 'type "2026-12-31" into "Due"', 'choose "Large" from "Size"');
    await play('see "new, Ann, 2026-12-31, Large"', 'type "Fresh" into "Note"', 'see "Fresh"', 'not see "old note"', 'not see "Button pressed"');
  }));

await test('a form step that does not fit the field says what to write', () =>
  onPage(true, async ({ page, play }) => {
    await play('go to "/form"');
    await assert.rejects(play('type "31-12-2026" into "Due"'), /Expected a value like "2026-12-31" for "Due", not "31-12-2026"/);
    await assert.rejects(play('type "Large" into "Size"'), /Write: choose "Large" from "Size"/);
    await assert.rejects(play('choose "Huge" from "Size"'), /Expected "Huge" in "Size", but it only has "Small", "Large"/);
    await assert.rejects(play('choose "Red" from "Colour"'), /click "Colour", and then click "Red"/);
    await page.setContent('<label><span>Status</span> <span>*</span> <select><option>Open</option><option>Done</option></select></label>');
    await assert.rejects(play('type "Done" into "Status"'), /Write: choose "Done" from "Status"/);
    await page.setContent('<label>Servings <input type="number" value="4"></label>');
    await assert.rejects(play('type "many" into "Servings"'), /Expected a number for "Servings", not "many"/);
    await page.setContent('<label>Resume <input type="file"></label>');
    await assert.rejects(play('type "me.pdf" into "Resume"'), /a click on "Resume" doesn't lead to one/);
  }));

await test('"choose" and "type" only do what a visitor can do', () =>
  onPage(true, async ({ page, play }) => {
    await page.setContent('<label>Size <select><option>S</option><option disabled>XL</option><optgroup label="Sold out" disabled><option>XXL</option></optgroup><option hidden>None</option></select></label>');
    for (const size of ['XL', 'XXL']) await assert.rejects(play(`choose "${size}" from "Size"`), new RegExp(`Expected to choose "${size}" from "Size", but that option is disabled`));
    await assert.rejects(play('choose "None" from "Size"'), /it only has "S", "XL", "XXL"/);
    assert.equal(await page.locator('select').inputValue(), 'S');
    await page.setContent('<label>Code <input readonly value="old" onfocus="this.readOnly = false"></label><label>Size <select><option disabled>S</option><option>L</option><option value="free">S</option></select></label>');
    await play('choose "S" from "Size"');
    assert.equal(await page.locator('select').inputValue(), 'free');
    await play('type "new" into "Code"');
    assert.equal(await page.locator('input').inputValue(), 'new');
    await page.setContent('<label>Size <select><option>S</option><option id="late" disabled>XL</option></select></label><script>setTimeout(() => { late.disabled = false; }, 1500)</script>');
    await play('choose "XL" from "Size"');
    assert.equal(await page.locator('select').inputValue(), 'XL');
  }));

await test('a "type" step that ends up nowhere fails', () =>
  onPage(true, async ({ page, play }) => {
    await page.setContent('<a href="#x">Comments</a><p>Notes</p><textarea></textarea><label>Code <input readonly value="old"></label>');
    await assert.rejects(play('type "hello" into "Comment"'), /"Comment" is a button or a link/);
    await assert.rejects(play('type "hello" into "Notes"'), /a click on "Notes" doesn't lead to one/);
    await assert.rejects(play('type "new" into "Code"'), /"Code" is read-only/);
    await page.setContent('<div contenteditable><p>Old words</p></div>');
    await play('type "New" into "Old words"', 'see "New"', 'not see "Old words"');
  }));

await test('"choose" waits for options that arrive later', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/travel"', 'choose "France" from "Country"', 'choose "Lyon" from "City"', 'see "To Lyon"');
  }));

await test('a step waits for as long as the page is still loading, and not longer', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/report"', 'click "Load"', 'not see "Old news"', 'click "Load"', 'see "Slower news"');
    const start = Date.now();
    await assert.rejects(play('see "Missing"'), /isn't on the page/);
    assert.ok(Date.now() - start < 15_000);
  }));

await test('a field is found by its whole name before a name that only contains it', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/sign-up"', 'type "Ann" into "Name"', 'see "/ Ann / Paris"', 'type "ann1" into "User"', 'see "ann1 / Ann / Paris"');
  }));

await test('"not see" also looks at the text inside a field', () =>
  onPage(true, async ({ play }) => {
    await play('go to "/sign-up"');
    await assert.rejects(play('not see "paris"'), /Expected not to see "paris"/);
    await play('type "Rome" into "City"', 'not see "paris"');
  }));

await test('"go to" stays in the app, whatever the pull request says', () =>
  onPage(true, async ({ page, play }) => {
    const before = page.url();
    for (const path of ['https://example.com', '//example.com', '/\\example.com']) {
      await assert.rejects(play(`go to "${path}"`), /outside the app/);
    }
    assert.equal(page.url(), before);
  }));

await test('a page that errors, stays empty or refuses the connection could not run', () =>
  onPage(true, async ({ page, play }) => {
    await assert.rejects(play('go to "/broken"'), CouldNotRun);
    await assert.rejects(play('go to "/empty"'), /stayed empty/);
    await assert.rejects(open(page, 'http://127.0.0.1:9', '/'), CouldNotRun);
  }));

await test('pointing out what a step sees leaves the page itself alone', () =>
  onPage(true, async ({ page, play }) => {
    await showCursor(page);
    const heading = page.locator('h1');
    const html = await heading.evaluate((el) => el.outerHTML);
    const plain = await heading.screenshot();
    await play('see "Share this page"');
    assert.equal(await heading.evaluate((el) => el.outerHTML), html);
    await page.waitForTimeout(400);
    assert.notDeepEqual(await heading.screenshot(), plain);
    await page.waitForTimeout(1500);
    assert.deepEqual(await heading.screenshot(), plain);
  }));

await test('the cursor shows once, over the page', () =>
  onPage(true, async ({ page }) => {
    await showCursor(page);
    await showCursor(page);
    assert.equal(await page.evaluate(() => document.querySelectorAll(':popover-open').length), 1);
  }));

await test('the pointer is there while clicking, and gone from what the click changed', () =>
  onPage(true, async ({ page, play }) => {
    const button = page.locator('#copy');
    await button.hover();
    const plain = await button.screenshot();
    await showCursor(page);
    await play('hover "Copy"');
    assert.notDeepEqual(await button.screenshot(), plain);
    await play('click "Copy"');
    await page.waitForTimeout(900);
    assert.deepEqual(await button.screenshot(), plain);
  }));

const onHtml = (html: string, use: (player: Player) => Promise<void>): Promise<void> =>
  onPage(true, async (player) => {
    await player.page.setContent(html);
    await use(player);
  });

await test('text counts as seen only where a visitor can see it', async () => {
  const unseen = ['<p style="opacity:0">Saved</p>', '<div style="max-height:0;overflow:hidden"><p>Saved</p></div>', '<p>Sa<span hidden>ved</span></p>', '<div style="overflow:hidden;width:200px"><p style="margin-left:300px;width:90px">Saved</p></div>'];
  for (const html of unseen) {
    await onHtml(html, async ({ play }) => {
      await assert.rejects(play('see "Saved"'), /isn't on the page/, html);
      await play('not see "Saved"');
    });
  }
  const seen = [
    '<div style="position:fixed;inset:0;overflow:hidden"><div style="height:100%;overflow:auto"><p style="margin-top:3000px">Saved</p></div></div>',
    '<nav style="overflow:hidden;height:20px">Menu<p style="position:absolute;top:60px">Saved</p></nav>',
    '<p style="text-transform:uppercase">Sa<b>v</b>ed</p>', '<input type="submit" value="Saved">', '<p hidden>Saved</p><p>Saved</p>',
  ];
  for (const html of seen) await onHtml(html, ({ play }) => play('see "Saved"'));
  const slotted = "<x-tab>Saved</x-tab><script>document.querySelector('x-tab').attachShadow({ mode: 'open' }).innerHTML = '<style>:host { display: contents }</style><div><slot></slot></div>'</script>";
  for (const html of ['<h1>Page</h1><div style="display:contents;overflow:hidden">Saved</div>', slotted]) {
    await onHtml(html, async ({ play }) => {
      await play('see "Saved"');
      await assert.rejects(play('not see "Saved"'), /but it is on the page/, html);
    });
  }
  const contents = '<div style="opacity:0"><p style="display:contents">Saved</p></div>';
  await onHtml(contents, ({ play }) => play('not see "Saved"'));
});

const framedText = (style: string): string => `<h1>Page</h1><iframe style="${style}" srcdoc="<p style='margin-top:900px'>Saved</p><iframe srcdoc='<p>Deep</p>'></iframe>"></iframe>`;

await test('text in a frame counts, when the frame is in sight', async () => {
  await onHtml(framedText(''), async ({ play }) => {
    await play('see "Saved"', 'see "Deep"');
    await assert.rejects(play('not see "Saved"'), /but it is on the page/);
  });
  await onHtml(framedText('display:none'), ({ play }) => play('not see "Saved"', 'not see "Deep"'));
});

const styled = (rule: string, html = '<p title="Sold out">9 euro</p>'): string => `<style>p::before { ${rule} }</style><h1>Page</h1>${html}`;

await test('text that a stylesheet adds counts, when it is in sight', async () => {
  for (const [rule, text] of [['content: "Sold out"', 'Sold out'], ['content: attr(title)', 'Sold out'], ['content: "Only "', 'Only 9 euro'], [String.raw`content: "Don\'t"`, "Don't"], ['content: "→" / "Sold out"', '→']] as const) {
    await onHtml(styled(rule), async ({ play }) => {
      await play(`see "${text}"`);
      await assert.rejects(play(`not see "${text}"`), /but it is on the page/, rule);
    });
  }
  for (const hidden of ['display: none', 'visibility: hidden', 'opacity: 0']) await onHtml(styled(`content: "Sold out"; ${hidden}`), ({ play }) => play('not see "Sold out"'));
  for (const html of ['<p hidden>9 euro</p>', '<div style="height:0;overflow:hidden"><p>9 euro</p></div>']) await onHtml(styled('content: "Sold out"', html), ({ play }) => play('not see "Sold out"'));
  await onHtml(styled('content: " "', '<p>Tea <span style="opacity:0">Sold out</span></p>'), ({ play }) => play('see "Tea"'));
});

await test('dots and quotes match however they are typed', async () => {
  for (const [shown, named] of [['Loading…', 'Loading...'], ['Loading...', 'Loading…'], ['It’s “done”', 'It\'s “done”']]) {
    await onHtml(`<p>${shown}</p>`, async ({ play }) => {
      await play(`see "${named}"`);
      await assert.rejects(play(`not see "${named}"`), /but it is on the page/);
    });
  }
});

await test('a step finds a name however its dots and quotes are typed', async () => {
  await onHtml('<input placeholder="Search…"><button onclick="said.textContent = box.value">Don’t “stop”</button><p id="said"></p><script>const box = document.querySelector("input")</script>', ({ play }) => play('type "tea" into "Search..."', 'click "Don\'t"', 'see "tea"'));
});

await test('"not see" waits for the text to go, and for text that is still on its way', async () => {
  await onHtml('<p id="row">Assam</p><script>setTimeout(() => row.remove(), 1200)</script>', ({ play }) => play('not see "Assam"'));
  await onHtml('<p id="row"></p><script>setTimeout(() => { row.textContent = "Failed"; }, 900)</script>', async ({ play }) => {
    await assert.rejects(play('not see "Failed"'), /Expected not to see "Failed"/);
  });
});

await test('a picture that did not load is not seen, and one far down the page is', async () => {
  await onPage(true, async ({ page, play }) => {
    await page.evaluate(() => { document.body.innerHTML = '<img src="/gone.png" width="80" height="40"><p style="height:9000px"></p><img loading="lazy" src="/far.svg" width="80" height="40">'; });
    await play('see picture "far"');
    await assert.rejects(play('see picture "gone"'), /but it didn't load/);
  });
});

const COVERED: [name: string, html: string, step: string][] = [
  ['behind an open dialog', '<button>Save</button><dialog id="box"><button onclick="document.title = \'done\'">Save</button></dialog><script>box.showModal()</script>', 'click "Save"'],
  ['in a menu that waits outside the screen', '<nav style="position:fixed;left:-300px;width:200px"><button>Save</button></nav><button onclick="document.title = \'done\'">Save</button>', 'click "Save"'],
  ['under its own look', '<label style="position:relative" onclick="document.title = \'done\'"><input type="checkbox" style="position:absolute;inset:0;opacity:0.1"><span style="position:relative;background:red">Save</span></label>', 'click "Save"'],
  ['under a bar that stays, until it is scrolled to', '<div style="position:fixed;bottom:0;height:100px;width:100%;background:red">Bar</div><button style="margin-top:640px" onclick="document.title = \'done\'">Save</button><p style="height:3000px"></p><button>Save</button>', 'click "Save"'],
  ['under a screen that goes away', '<div id="busy" style="position:fixed;inset:0;background:red"></div><button onclick="document.title = \'done\'">Save</button><script>setTimeout(() => busy.remove(), 2500)</script>', 'click "Save"'],
  ['in a web component', '<x-a></x-a><script>document.querySelector("x-a").attachShadow({ mode: "open" }).innerHTML = "<button onclick=\\"document.title = \'done\'\\"><b>Save</b></button>"</script>', 'click "Save"'],
  ['as a hidden label under an icon', '<details><summary onclick="document.title = \'done\'" style="width:40px"><img alt="" width="20" height="20" style="position:relative;z-index:2"><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)">Save</span></summary><p>Edit</p></details>', 'click "Save"'],
  ['a field behind an open dialog', '<input aria-label="Name"><dialog id="box"><input aria-label="Name" oninput="document.title = \'done\'"></dialog><script>box.showModal()</script>', 'type "Ann" into "Name"'],
];

await test('a step takes what a visitor can click, not what is covered', async () => {
  for (const [name, html, step] of COVERED) {
    await onHtml(html, async ({ page, play }) => {
      await play(step);
      assert.equal(await page.title(), 'done', name);
    });
  }
});

await test('a step on something that stays covered says what is in the way', async () => {
  await onHtml('<button>Save</button><button style="position:relative;z-index:2">Save all</button><div style="position:fixed;inset:0;z-index:1"></div>', ({ play }) => assert.rejects(play('click "Save"'), /"Save" is on the page, but it is covered by <div>, so a visitor can't click it/));
  await onHtml('<button style="position:fixed;left:-300px">Save</button>', ({ play }) => assert.rejects(play('click "Save"'), /it is outside the screen/));
});

await test('"type" never presses a button or a link to get to a field', async () => {
  for (const opener of ['<button onclick="d.showModal()"><b>Search</b></button>', '<a href="#" onclick="d.showModal()">Search</a>', '<div role="button" onclick="d.showModal()">Search</div>']) {
    await onHtml(`${opener}<dialog id="d"><input autofocus></dialog>`, async ({ page, play }) => {
      await assert.rejects(play('type "tea" into "Search"'), /"Search" is a button or a link/, opener);
      assert.equal(await page.locator('dialog').getAttribute('open'), null);
    });
  }
});

await test('a shortcut is sent the way a keyboard sends it', () =>
  onHtml('<p id="said"></p><script>onkeydown = ({ key }) => { said.textContent += `[${key}]`; }</script>', ({ play }) =>
    play('press "Control+K"', 'press "Control+Shift+K"', 'press "K"', 'press "Escape"', 'see "[Control][k][Control][Shift][K][K][Escape]"')));

await test('looking for what can be clicked does not move the page', () =>
  onHtml('<button style="margin-top:3000px">Save</button>', async ({ page }) => {
    await page.evaluate(() => { scrollTo(0, 100); document.title = '0'; addEventListener('scroll', () => { if (scrollY !== 100) document.title = 'moved'; }); });
    await findToPoint(page, 'Save');
    assert.deepEqual([await page.title(), await page.evaluate(() => scrollY)], ['0', 100]);
  }));
