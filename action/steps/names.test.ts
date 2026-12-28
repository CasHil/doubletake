import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from '../fixture/play.ts';

const fields = (...names: string[]): string => `${names.map((name) => `<label>${name} <input></label>`).join('')}<p id="said"></p><script>oninput = () => { said.textContent = [...document.querySelectorAll('input')].map(({ value }) => value || '-').join(' '); }</script>`;

const buttons = (...names: string[]): string => `${names.map((name) => `<button onclick="said.textContent = 'Clicked ' + textContent">${name}</button>`).join('')}<p id="said"></p>`;

await test('a name is found whole before a longer name that contains it', async () => {
  for (const [names, step, said] of [[['Username', 'Name *'], 'type "Ann" into "Name"', '- Ann'], [['Username', 'Name (as on your passport)'], 'type "Ann" into "Name"', '- Ann'], [['Usernames', 'Full name'], 'type "Ann" into "name"', '- Ann'], [['Username', 'City'], 'type "Ann" into "User"', 'Ann -']] as const) {
    await onHtml(fields(...names), async ({ play }) => { await assert.doesNotReject(play(step, `see "${said}"`), names.join()); });
  }
  await onHtml(buttons('Unsave', '→ Save'), ({ play }) => play('click "Save"', 'see "Clicked → Save"'));
  await onHtml(buttons('Don’t “stop”'), ({ play }) => play('click "Don\'t"', 'see "Clicked Don\'t"'));
});

const CLICKED = '<p id="said"></p><script>onclick = ({ target }) => { if (target.matches("button, a")) said.textContent = "Clicked " + target.textContent; }</script>';
const TYPED = '<p id="said"></p><script>oninput = ({ target }) => { said.textContent = "Typed " + target.value; }</script>';

await test('of longer names, one that has it as whole words goes first, and then the first on the page', async () => {
  for (const [html, step, said] of [
    ['<button>Place order</button><a href="#all">Order history</a>', 'click "Order"', 'Place order'],
    ['<button>Select all</button><button>All products</button>', 'click "All"', 'Select all'],
    ['<button>Reorder</button><a href="#all">Order history</a>', 'click "Order"', 'Order history'],
    ['<button>Reorder</button><button>Preorder</button>', 'click "Order"', 'Reorder'],
    ['<p>Unsaved</p><div role="none" onclick="said.textContent = \'Clicked Save now\'">Save now</div>', 'click "Save"', 'Save now'],
    ['<a href="#all">toString</a>', 'click "toString"', 'toString'],
    ['<button>The constructor</button>', 'click "constructor"', 'The constructor'],
    ['<button>Run `make` now</button>', 'click "`make`"', 'Run `make` now'],
    ['<button>Type ` here</button>', 'click "` here"', 'Type ` here'],
  ] as const) await onHtml(`${html}${CLICKED}`, async ({ play }) => { await assert.doesNotReject(play(step, `see "Clicked ${said}"`), html); });
});

const BESIDE_PLAIN_TEXT = [
  ['<h2>Delete?</h2><button>Delete account</button>', 'click "Delete"', 'Clicked Delete account'],
  ['<p>Subscribe!</p><button>Subscribe now</button>', 'click "Subscribe"', 'Clicked Subscribe now'],
  ['<p>Pricing:</p><a href="#all">All pricing</a>', 'click "Pricing"', 'Clicked All pricing'],
  ['<div role="dialog" aria-label="Delete item?"><p>Sure?</p><button>Delete item now</button></div>', 'click "Delete item"', 'Clicked Delete item now'],
  ['<div><span>Name:</span> <input placeholder="Your full name"></div>', 'type "Ann" into "Name"', 'Typed Ann'],
  ['<table><tr><td>Email:</td><td><input aria-label="Email address"></td></tr></table>', 'type "Ann" into "Email"', 'Typed Ann'],
  ['<button>Email:</button><input aria-label="Email address">', 'type "Ann" into "Email"', 'Typed Ann'],
] as const;

await test('a longer name of a button, link or field goes before plain text that is only the name', async () => {
  for (const [html, step, said] of BESIDE_PLAIN_TEXT) {
    await onHtml(`${html}${step.startsWith('type') ? TYPED : CLICKED}`, async ({ play }) => { await assert.doesNotReject(play(step, `see "${said}"`), html); });
  }
});

const UNIT = '<option>days</option><option>hours</option></select>';
const PICKED = '<p id="said"></p><script>oninput = ({ target }) => { said.textContent = `${target.localName}: ${target.value ?? target.innerText}`; }</script>';

await test('a label that is tied to nothing leads to the field right after it', async () => {
  for (const [html, step, said] of [
    ['<label>Name</label><input placeholder="Ann">', 'type "Bob" into "Name"', 'input: Bob'],
    ['<label>Name *</label> <br> <div><span>€</span><input></div>', 'type "8" into "Name"', 'input: 8'],
    ['<label><span>Name</span></label><input>', 'type "Bob" into "Name"', 'input: Bob'],
    ['<label><b>Name</b> <i>*</i></label><input>', 'type "Bob" into "Name"', 'input: Bob'],
    [`<label><b>Unit</b>:</label><select>${UNIT}`, 'choose "hours" from "Unit"', 'select: hours'],
    ['<label for="gone">Name</label><textarea></textarea>', 'type "Bob" into "Name"', 'textarea: Bob'],
    ['<label for="editor">Name</label><div id="editor" contenteditable style="height:20px"></div>', 'type "Bob" into "Name"', 'div: Bob'],
    ['<label>Name</label><div><input type="hidden"><input type="checkbox"><input></div>', 'type "Bob" into "Name"', 'input: Bob'],
    [`<label>Unit</label><select>${UNIT}`, 'choose "hours" from "Unit"', 'select: hours'],
    [`<label for="n">Period</label><input id="n"><select>${UNIT}`, 'choose "hours" from "Period"', 'select: hours'],
    [`<label for="n">Period</label><input id="n"><select>${UNIT}`, 'type "8" into "Period"', 'input: 8'],
  ] as const) await onHtml(`${html}${PICKED}`, async ({ play }) => { await assert.doesNotReject(play(step, `see "${said}"`), html); });
});

await test('a control with that name goes before a drop-down with a longer one', async () => {
  for (const [html, message] of [
    [`<label>Unit</label><input><label>Units <select>${UNIT}</label>`, /Expected a drop-down/],
    [`<input role="combobox" aria-label="Unit" readonly><label>Shoe unit <select>${UNIT}</label>`, /Expected a drop-down/],
    [`<button aria-label="Unit">days</button><p></p><label for="q">Unit price</label><input id="q"><select>${UNIT}`, /Expected a drop-down/],
    [`<button aria-label="Unit">days</button><p></p><label>Unit price</label><select>${UNIT}`, /Expected a drop-down/],
  ] as const) await onHtml(html, async ({ page, play }) => {
    await assert.rejects(play('choose "hours" from "Unit"'), message, html);
    assert.equal(await page.locator('select').inputValue(), 'days', html);
  });
  await onHtml(`<button aria-label="Unit">days</button><label>Unit: <select>${UNIT}</label>`, async ({ page, play }) => {
    await play('choose "hours" from "Unit"');
    assert.equal(await page.locator('select').inputValue(), 'hours');
  });
});

await test('a label never leads to a field that may belong to another name', async () => {
  for (const html of [
    '<label>Name of your pet</label><input>', '<label><b>Name</b> of your pet</label><input>', '<label>Name</label><input aria-label="Nickname">', '<label>Name</label><input title="Nickname">', '<label>Name</label><input id="other"><p><label for="other">Nickname</label></p>', '<label>Name</label><input aria-labelledby="other"><p id="other">Nickname</p>',
    '<label>Name</label><div><label>Nickname</label><input></div>', '<label>Name</label><div><input><input></div>', '<label>Name</label><p>Ann</p><input>', '<div><label>Name</label></div><input>',
    '<input type="checkbox" id="c"><label for="c">Name</label><input>', '<label>Name <input type="checkbox"></label><input>', '<label>Name</label><input type="checkbox"><input>',
  ]) await onHtml(`${html}${PICKED}`, async ({ page, play }) => {
    await assert.rejects(play('type "Bob" into "Name"'), /doesn't lead to one/, html);
    assert.doesNotMatch(await page.locator('#said').innerText(), /Bob/, html);
  });
  for (const other of [`<select aria-label="Unit">${UNIT}`, `<select id="u">${UNIT}<label for="u">Unit</label>`, `<p>in</p><select>${UNIT}`, `<div><select>${UNIT}</div>`]) {
    await onHtml(`<label for="n">Period</label><input id="n">${other}`, ({ play }) => assert.rejects(play('choose "hours" from "Period"'), /Expected a drop-down/, other));
  }
  await onHtml(`<label>Size <select>${UNIT}</label><select>${UNIT}`, ({ play }) => assert.rejects(play('choose "weeks" from "Size"'), /only has/));
});
