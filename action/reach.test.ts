import assert from 'node:assert/strict';
import test from 'node:test';
import { CouldNotRun } from './errors.ts';
import { onHtml } from './fixture/play.ts';
import { findToPoint } from './steps.ts';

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

await test('a control that takes no clicks is not clicked, also when a field lies under it', async () => {
  const over = 'style="pointer-events:none;position:absolute;right:5px;bottom:5px"';
  const controls = [
    `<button ${over}>Send</button>`, `<a href="#" ${over}><b>Send</b></a>`, `<input type="submit" value="Send" ${over}>`, `<input type="button" value="Send" ${over}>`,
    `<input type="checkbox" aria-label="Send" ${over}>`, `<div role="menuitem" ${over}>Send</div>`, `<div role="tab" ${over}><b>Send</b></div>`, `<div tabindex="0" ${over}>Send</div>`,
  ];
  for (const button of controls) {
    await onHtml(`<div style="position:relative;width:300px"><textarea style="width:100%;height:80px"></textarea>${button}</div>`, ({ play }) => assert.rejects(play('click "Send"'), /a click goes past it, to <textarea>|it is covered by <textarea>/, button));
  }
});

await test('a hint that lets clicks through to its own field is clicked', () => {
  const hint = 'style="pointer-events:none;position:absolute;left:5px;top:5px"';
  return onHtml(`<div role="dialog" style="position:relative;width:300px"><div contenteditable role="textbox" style="height:80px"></div><p ${hint}>Write here</p></div>`, ({ play }) => play('click "Write here"'));
});

await test('a click that was done is not called covered by what it opened', async () => {
  const cover = '<div style="position:fixed;inset:0;background:#fff">Loading</div>';
  await onHtml(`<button onclick="document.body.insertAdjacentHTML('beforeend', '${cover.replaceAll('"', '&quot;')}'); location.href = '/hang'">Save</button>`, ({ play }) =>
    assert.rejects(play('click "Save"'), (error) => error instanceof CouldNotRun && error.message.includes('still loading after 30 seconds')));
  await onHtml(`<p onclick="document.body.insertAdjacentHTML('beforeend', '${cover.replaceAll('"', '&quot;')}')">Name</p>`, ({ play }) =>
    assert.rejects(play('type "Ann" into "Name"'), /a click on "Name" doesn't lead to one/));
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

const FIELD = '<label for="p">Period</label> <input id="p" value="1">';
const UNITS = '<option>days</option><option>hours</option></select>';

await test('"choose" takes a drop-down right after the field, and never one with its own name', async () => {
  await onHtml(`${FIELD} <select>${UNITS}`, async ({ page, play }) => {
    await play('choose "hours" from "Period"');
    assert.equal(await page.locator('select').inputValue(), 'hours');
  });
  for (const other of [`<br><label for="u">Unit</label> <select id="u">${UNITS}`, `<label>Unit <select>${UNITS}</label>`, `<select aria-label="Unit">${UNITS}`, `<p>Unit</p><select>${UNITS}`, ` Unit <select>${UNITS}`]) {
    await onHtml(`<form>${FIELD}${other}</form>`, async ({ page, play }) => {
      await assert.rejects(play('choose "hours" from "Period"'), /Expected a drop-down/, other);
      assert.equal(await page.locator('select').inputValue(), 'days', other);
    });
  }
});

const custom = (hidden: string, id = ''): string => `<button ${id} role="combobox">days</button><select ${hidden}>${UNITS}`;

await test('"choose" never changes a drop-down that a visitor cannot use, or one after a button', async () => {
  const small = 'style="position:absolute;width:1px;height:1px;overflow:hidden"';
  for (const html of [
    `<label for="s">Period</label>${custom(`aria-hidden="true" tabindex="-1" ${small}`, 'id="s"')}`, `<label>Period</label><div>${custom(`aria-hidden="true" ${small}`)}</div>`,
    `<label>Period</label><div>${custom(small)}</div>`, `<label>Period</label><div>${custom('style="position:absolute;left:-900px"')}</div>`, `<label>Period</label><div aria-hidden="true"><select>${UNITS}</div>`,
    `${FIELD}<select ${small}>${UNITS}`, `${FIELD}<select hidden>${UNITS}`, `<button>Period</button><select>${UNITS}`, `<p>Period</p><select>${UNITS}`,
  ]) await onHtml(html, async ({ page, play }) => {
    await assert.rejects(play('choose "hours" from "Period"'), /Expected a drop-down/, html);
    assert.equal(await page.locator('select').inputValue(), 'days', html);
  });
});

await test('a loose label leads to the field right after it, and never to one with its own name', async () => {
  for (const field of ['<input>', '<br><div><input></div>', '<textarea></textarea>', '<div id="editor" contenteditable></div>']) {
    await onHtml(`<label for="editor">Name</label>${field}`, ({ play }) => play('type "Ann" into "Name"'));
  }
  const others = [
    '<label>Period</label><select aria-label="Unit">', '<label>Period</label><select title="Unit">', '<label>Period</label><select id="u">', '<label>Period</label><div><label>Unit</label><select>',
    '<input type="checkbox" id="c"><label for="c">Period</label><select>',
  ];
  for (const other of others) {
    await onHtml(`${other}${UNITS}<p><label for="u">Unit</label></p>`, async ({ page, play }) => {
      await assert.rejects(play('choose "hours" from "Period"'), /Expected a drop-down/, other);
      assert.equal(await page.locator('select').inputValue(), 'days', other);
    });
  }
  await onHtml('<label>Name</label><input aria-label="Nickname">', ({ play }) => assert.rejects(play('type "Ann" into "Name"'), /doesn't lead to one/));
});

const look = (off: string): string => `<label style="position:relative;display:inline-block;width:60px;height:30px"><input type="checkbox" ${off} aria-label="Dark mode" style="opacity:0;margin:0;width:60px;height:30px"><span style="position:absolute;inset:0;background:#ccc"></span></label>`;

await test('a switch that is disabled is not clicked, also when its own look covers it', async () => {
  await onHtml(look(''), async ({ page, play }) => {
    await play('click "Dark mode"');
    assert.equal(await page.locator('input').isChecked(), true);
  });
  for (const html of [look('disabled'), `<fieldset disabled>${look('')}</fieldset>`]) await onHtml(html, ({ play }) => assert.rejects(play('click "Dark mode"'), /not enabled/));
});
