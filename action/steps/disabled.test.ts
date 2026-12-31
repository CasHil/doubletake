import assert from 'node:assert/strict';
import test from 'node:test';
import { forEach } from '../fixture/at-once.ts';
import { onHtml } from '../fixture/play.ts';

const says = (text: string): string => `onclick="note.textContent += '${text}'"`;
const late = (html: string): string => `<div id="late" hidden style="position:relative;z-index:1">${html}</div><script>setTimeout(() => { late.hidden = false; }, TIME)</script>`;
const NOTE = '<p id="note"></p>';
const COVERED = '<b style="pointer-events:none">Library</b><span style="position:absolute;inset:0"></span>';

await test('a click takes the button with that name that is not disabled', async () => {
  for (const [html, step] of [
    [`<button disabled>Three</button><button ${says('Booked')}>Three</button>`, 'click "Three"'],
    [`<button aria-disabled="true" ${says('Wrong')}>Three</button><button ${says('Booked')}>Three</button>`, 'click "Three"'],
    [`<fieldset disabled><button>Three</button></fieldset><a href="#" ${says('Booked')}>Three</a>`, 'click "Three"'],
    [`<button id="late" disabled ${says('Booked')}>Three</button><button ${says('Wrong')}>Three</button><script>setTimeout(() => { late.disabled = false; }, 400)</script>`, 'click "Three"'],
    [`<button id="late" disabled ${says('Booked')}>Three</button><script>setTimeout(() => { late.disabled = false; }, 2500)</script>`, 'click "Three"'],
    [`<button disabled onpointerenter="note.textContent = 'Booked'">Three</button><button>Three</button>`, 'hover "Three"'],
    [`<label>Name <input disabled></label><label>Name <input oninput="note.textContent = 'Booked'"></label>`, 'type "Ann" into "Name"'],
  ] as const) await onHtml(`${html}${NOTE}`, async ({ page, play }) => {
    await assert.doesNotReject(play(step), html);
    assert.equal(await page.locator('#note').innerText(), 'Booked', html);
  });
});

await test('a click on a disabled button fails and says so, also when another name is free', async () => {
  for (const html of ['<button disabled>Three</button>', '<button disabled>Three</button><button disabled>Three</button>', `<button disabled>Three</button><button ${says('Wrong')}>Three seats</button>`, `<button disabled>Three</button><p ${says('Wrong')}>Three</p>`, '<div aria-disabled="true"><button>Three</button></div>']) {
    await onHtml(`${html}${NOTE}`, async ({ page, play }) => {
      await assert.rejects(play('click "Three"'), /"Three" is on the page, but it is disabled, so a visitor can't click it/, html);
      assert.equal(await page.locator('#note').innerText(), '', html);
    });
  }
});

await test('a hover on a covered button says what covers it, also when the button is disabled', async () => {
  const cover = '<div style="position:fixed;inset:0"></div>';
  await onHtml(`<button disabled>Save</button>${cover}`, ({ play }) => assert.rejects(play('hover "Save"'), /it is covered by <div>/));
  const free = `<button id="free" style="position:relative;z-index:1" onpointerenter="note.textContent = 'Saved'">Save</button>`;
  for (const html of [free, `${free}<script>free.hidden = true; setTimeout(() => { free.hidden = false; }, 2500)</script>`]) {
    await onHtml(`<button disabled>Save</button>${cover}${html}${NOTE}`, async ({ page, play }) => {
      await assert.doesNotReject(play('hover "Save"'), html);
      assert.equal(await page.locator('#note').innerText(), 'Saved', html);
    });
  }
});

await test('a free control that comes later goes before a disabled one that is covered, and before one with the name in its title', async () => {
  const cover = '<div style="position:fixed;inset:0"></div>';
  for (const [html, step, time] of [
    [`<button disabled>Save</button>${cover}${late(`<button ${says('Saved')}>Save</button>`)}`, 'click "Save"', 2500],
    [`<button disabled>Save</button>${late(`<button ${says('Saved')}>Save</button>`)}`, 'click "Save"', 2500],
    [`<label>Name <input disabled></label>${cover}${late(`<label>Name <input oninput="note.textContent = 'Saved'"></label>`)}`, 'type "Ann" into "Name"', 2500],
    [`<button title="Save draft" ${says('Wrong')}>x</button>${late(`<button ${says('Saved')}>Save</button>`)}`, 'click "Save"', 500],
  ] as const) await onHtml(`${html.replace('TIME', String(time))}${NOTE}`, async ({ page, play }) => {
    await assert.doesNotReject(play(step), html);
    assert.equal(await page.locator('#note').innerText(), 'Saved', html);
  });
});

await test('a control is found by its title when nothing says the name', async () => {
  const icon = '<style>button[title]::before { content: "\\2699" }</style>';
  for (const html of [`${icon}<button title="Settings" ${says('Open')}></button>`, `${icon}<button title="Settings" ${says('Wrong')}></button><button ${says('Open')}>All settings</button>`]) {
    await onHtml(`${html}${NOTE}`, ({ play }) => assert.doesNotReject(play('click "Settings"', 'see "Open"'), html));
  }
  await onHtml('<section title="Settings">Colours</section>', ({ play }) => assert.rejects(play('click "Settings"'), /Nothing on the page says/));
});

await test('a word in a label is clicked where another part of that label lies over it', async () => {
  await onHtml(`<label style="position:relative"><input type="checkbox" onchange="note.textContent = 'Open'" style="pointer-events:none">${COVERED}</label>${NOTE}`, ({ play }) => play('click "Library"', 'see "Open"'));
  await onHtml(`<div style="position:relative">${COVERED}</div>`, ({ play }) => assert.rejects(play('click "Library"'), /it is covered by <span>/));
});

await test('a button or a link in a label or a summary is not clicked when the label or the summary gets the click', async () => {
  const over = '<i style="position:absolute;inset:0"></i>';
  await forEach([
    ['<details><summary>Row <button style="pointer-events:none">Delete</button></summary>x</details>', false],
    ['<details><summary>Row <a href="#" style="pointer-events:none">Delete</a></summary>x</details>', false],
    ['<label><input type="checkbox"> <button style="pointer-events:none">Delete</button></label>', false],
    ['<label><input type="checkbox"> <a href="#" style="pointer-events:none">Delete</a></label>', false],
    ['<label><input type="checkbox"> Row <b role="tab" style="pointer-events:none">Delete</b></label>', false],
    [`<label style="position:relative"><input type="checkbox"> <button>Delete</button>${over}</label>`, false],
    ['<label style="position:relative"><input type="checkbox"> <b style="pointer-events:none">Delete</b><a href="#" style="position:absolute;inset:0"></a></label>', false],
    ['<label><button style="pointer-events:none">Delete</button></label>', true],
    ['<label><input type="checkbox"> <b style="pointer-events:none">Delete</b></label>', true],
    [`<label style="position:relative"><input type="checkbox"> <b>Delete</b>${over}</label>`, true],
    ['<details><summary>Row <b style="pointer-events:none">Delete</b></summary>x</details>', true],
  ] as const, ([html, holds]) => onHtml(html, async ({ play }) => {
    await (holds ? play('click "Delete"') : assert.rejects(play('click "Delete"'), /a click goes past it|it is covered by/, html));
  }));
});
