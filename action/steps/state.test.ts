import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from '../fixture/play.ts';

type Pair = [holds: string, not: string, step: string];

const DIALOG = '<div role="dialog" tabindex="-1"><h2>Search</h2>';
const FOCUSED_DIALOG = '<div role="dialog" tabindex="-1" autofocus><h2>Search</h2>';
const FOCUS = "<script>document.querySelector('[autofocus]')?.focus()</script>";
const PAIRS: Pair[] = [
  ['<button disabled>Send</button>', '<button>Send</button>', 'see "Send" disabled'],
  ['<h2>Send</h2><button aria-disabled="true"><b>Send</b></button>', '<h2>Send</h2><button><b>Send</b></button>', 'see "Send" disabled'],
  [`<div role="dialog" tabindex="-1" aria-labelledby="t"><h2 id="t">Send</h2><button disabled>Send</button></div>`, `<div role="dialog" tabindex="-1" aria-labelledby="t"><h2 id="t">Send</h2><button>Send</button></div>`, 'see "Send" disabled'],
  ['<div aria-disabled="false"><h2>Send</h2><button disabled>Send</button></div>', '<div aria-disabled="false"><h2>Send</h2><button>Send</button></div>', 'see "Send" disabled'],
  ['<div aria-disabled="true"><h2>Anna</h2><p>Away</p></div>', '<div aria-disabled="false"><h2>Anna</h2><p>Away</p></div>', 'see "Anna" disabled'],
  ['<label>Name</label><input disabled>', '<label>Name</label><input>', 'see "Name" disabled'],
  ['<label><input type="checkbox"> I accept the <a href="#" autofocus>Terms</a></label>', '<label><input type="checkbox" autofocus> I accept the <a href="#">Terms</a></label>', 'see "Terms" focused'],
  ['<fieldset disabled><label>Name <input></label></fieldset>', '<label>Name <input></label>', 'see "Name" disabled'],
  ['<label><input type="checkbox" checked> Gift</label>', '<label><input type="checkbox"> Gift</label>', 'see "Gift" selected'],
  ['<input type="radio" id="a" checked><label for="a">Red</label>', '<input type="radio" id="a"><label for="a">Red</label>', 'see "Red" is selected'],
  ['<div role="tab" aria-selected="true">Notes</div>', '<div role="tab" aria-selected="false">Notes</div>', 'see the "Notes" tab selected'],
  ['<nav><a href="#" aria-current="page">Notes</a></nav>', '<nav><a href="#" aria-current="false">Notes</a></nav>', 'see "Notes" selected'],
  ['<nav><a href="#" aria-current="page">Notes</a></nav>', '<nav><a href="#" aria-current="">Notes</a></nav>', 'see "Notes" selected'],
  ['<ul><li role="tab" aria-selected="true"><a href="#">Notes</a></li></ul>', '<ul><li role="tab" aria-selected="false"><a href="#">Notes</a></li></ul>', 'see "Notes" selected'],
  ['<select aria-label="Size"><option>S</option><option selected>L</option></select>', '<select aria-label="Size"><option>S</option><option>L</option></select>', 'see "L" selected'],
  ['<input placeholder="Search" autofocus>', '<input placeholder="Search">', 'see "Search" focused'],
  ['<div tabindex="0" autofocus><b>Anna</b></div>', '<div tabindex="0"><b>Anna</b></div>', 'see "Anna" focused'],
  ['<main tabindex="-1"><h2>Send</h2><button disabled>Send</button></main>', '<main tabindex="-1"><h2>Send</h2><button>Send</button></main>', 'see "Send" disabled'],
  [`${DIALOG}<input aria-label="Search" autofocus></div>`, `${FOCUSED_DIALOG}<input aria-label="Search"></div>`, 'see "Search" focused'],
  ['<ul><li>Bob <button>Pay</button></li><li>Anna <button disabled>Pay</button></li></ul>', '<ul><li>Bob <button disabled>Pay</button></li><li>Anna <button>Pay</button></li></ul>', 'see "Pay" disabled in "Anna"'],
];

await test('"see" with a state holds only in that state', async () => {
  await Promise.all(PAIRS.map(async ([holds, not, step]) => {
    await onHtml(`${holds}${FOCUS}`, ({ play }) => assert.doesNotReject(play(step), holds));
    await onHtml(`${not}${FOCUS}`, ({ play }) => assert.rejects(play(step), /^Error: Expected to see ".*" (disabled|selected|focused), but it isn't (disabled|selected|focused)\.$/, not));
  }));
});

await test('a state that nobody can tell is a failure that says so', async () => {
  const unclear: [html: string, step: string, why: RegExp][] = [
    ['<p class="disabled">Send</p>', 'see "Send" disabled', /"Send" is on the page, but it isn't a button, a field or another control/],
    [`${FOCUSED_DIALOG}<p>Tea</p></div>`, 'see "Search" focused', /it isn't a field, a button or something else that can have the focus/],
    ['<ul><li class="active">Notes</li></ul>', 'see "Notes" selected', /nothing there says whether it is selected/],
    ['<table><tr aria-selected="true"><td>Anna</td><td><button>Pay</button></td></tr></table>', 'see "Pay" selected', /nothing there says whether it is selected/],
    ['<button disabled>Pay</button><button>Pay</button>', 'see "Pay" disabled', /more than one thing says that, and only a part is disabled\. Say in which row or card/],
    ['<p>Hello</p>', 'see "Send" disabled', /Nothing on the page says "Send"/],
  ];
  await Promise.all(unclear.map(([html, step, why]) => onHtml(html, ({ play }) => assert.rejects(play(step), why, step))));
});

await test('a selected row counts for its text, and a step waits for the state', async () => {
  await onHtml('<table><tr aria-selected="true"><td>Anna</td></tr></table>', ({ play }) => play('see "Anna" selected'));
  await onHtml('<button>Send</button><script>setTimeout(() => { document.querySelector("button").disabled = true }, 1000)</script>', ({ play }) => play('see "Send" disabled'));
});
