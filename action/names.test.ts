import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from './fixture/play.ts';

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
