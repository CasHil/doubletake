import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from '../fixture/play.ts';
import { markedRow } from './row.ts';

const DONE = `onclick="document.title = this.closest('[data-who]').dataset.who"`;
const button = `<button ${DONE}>Remove</button>`;
const LISTS: [kind: string, list: (row: (who: string, says: string) => string) => string, row: (who: string, says: string) => string][] = [
  ['a table', (row) => `<table>${row('Bob', 'Paid')}${row('Anna', 'Open')}</table>`, (who, says) => `<tr data-who="${who}"><td>${who}</td><td>${says}</td><td>${button}</td></tr>`],
  ['a list', (row) => `<ul>${row('Bob', 'Paid')}${row('Anna', 'Open')}</ul>`, (who, says) => `<li data-who="${who}">${who}: ${says} ${button}</li>`],
  ['cards without a role', (row) => `<div>${row('Bob', 'Paid')}${row('Anna', 'Open')}</div>`, (who, says) => `<div class="card ${who}" data-who="${who}"><h3>${who}</h3><p>${says}</p>${button}</div>`],
  ['rows of cells in a row', (row) => `<div>${row('Bob', 'Paid')}${row('Anna', 'Open')}</div>`, (who, says) => `<div class="row" data-who="${who}" style="display:flex"><div class="cell">${who}</div><div class="cell">${says}</div><div class="cell">${button}</div></div>`],
  ['cards in the columns of a table', (row) => `<table><tr><td><div>${row('Bob', 'Paid')}</div></td><td><div>${row('Anna', 'Open')}</div></td></tr></table>`, (who, says) => `<div class="card" data-who="${who}"><b>${who}</b> <i>${says}</i> ${button}</div>`],
  ['a table with a box in every cell', (row) => `<table>${row('Bob', 'Paid')}${row('Anna', 'Open')}</table>`, (who, says) => `<tr data-who="${who}"><td><div class="cell"><b>${who}</b><small>${who}@example.com</small></div></td><td><div class="cell">${says} ${button}</div></td></tr>`],
  ['a card next to one that is still empty', (row) => `<div style="display:flex">${row('Anna', 'Open')}<div class="card"><h3>Cas</h3></div></div><ul><li data-who="Bob">Bob: Paid ${button}</li></ul>`, (who, says) => `<div class="card" data-who="${who}"><h3>${who}</h3><p>${says}</p>${button}</div>`],
  ['cards next to a menu with the same name', (row) => `<nav><ul><li>Anna</li></ul></nav><div>${row('Bob', 'Paid')}${row('Anna', 'Open')}</div>`, (who, says) => `<article data-who="${who}"><b>${who}</b> ${says} ${button}</article>`],
];

await test('a step only looks in the row or card that says the name', async () => {
  await Promise.all(LISTS.map(async ([kind, list, row]) => {
    await onHtml(list(row), async ({ page, play }) => {
      await play('click "Remove" in "Anna"');
      assert.equal(await page.title(), 'Anna', kind);
      await play('see "Open" in "Anna"', 'not see "Paid" in "Anna"', 'see "Paid" in the row of "Bob"', 'hover "Remove" in "Bob"');
      await assert.rejects(play('not see "Open" in "Anna"'), /Expected not to see "Open" in the row or card with "Anna", but it is there/, kind);
    });
  }));
});

await test('what another row says does not count, also when the row says nothing else', async () => {
  const others = ['<ul><li>Anna</li><li>Bob <b>Paid</b></li></ul>', '<div><div class="row">Anna</div><div class="row"><i>Bob</i> <b>Paid</b></div></div>', '<div><p>Anna: open</p><p>Bob: Paid</p></div>'];
  await Promise.all(others.map((html) => onHtml(`<section>${html}</section><section>${html.replaceAll('Anna', 'Cas')}</section>`, ({ play }) => assert.rejects(play('see "Paid" in "Anna"'), /in the row or card with "Anna", but it isn't there, only "Anna/, html))));
});

await test('a step that cannot tell which row is meant says so', async () => {
  const twice = '<ul><li>Anna <button>Remove</button></li><li>Anna</li></ul>';
  const unclear: [html: string, step: string, why: RegExp][] = [
    ...['click "Remove" in "Anna"', 'see "Remove" in "Anna"', 'not see "Paid" in "Anna"'].map((step): [string, string, RegExp] => [twice, step, /2 rows or cards say "Anna", so it isn't clear which one is meant/]),
    ['<ul><li>Bob</li></ul>', 'not see "Paid" in "Anna"', /No row or card says "Anna"/],
    ['<h1>Anna</h1><button>Remove</button>', 'click "Remove" in "Anna"', /"Anna" is on the page, but not in something that Doubletake sees as a row or card/],
    ['<dl><dt>Anna</dt><dd>Open</dd><dt>Bob</dt><dd>Paid</dd></dl>', 'see "Paid" in "Anna"', /not in something that Doubletake sees as a row/],
    ['<ul><li>Anna <button>Edit</button></li></ul>', 'click "Remove" in "Anna"', /Nothing in the row or card with "Anna" says "Remove"\. It says "Anna Edit"/],
  ];
  await Promise.all(unclear.map(([html, step, why]) => onHtml(html, ({ play }) => assert.rejects(play(step), why, step))));
});

await test('a row with exactly that name goes before one with a longer name', () =>
  onHtml('<ul><li><i>Anna Smith</i> <b>Paid</b></li><li><i>Anna</i> <b>Open</b></li></ul>', ({ play }) => play('see "Open" in "Anna"', 'see "Paid" in "Anna Smith"')));

const DRAWN_LATER = `<ul id="list"></ul><script>
  setTimeout(() => { list.innerHTML = '<li>Bob</li><li>Anna Open</li>' }, 800);
  setTimeout(() => { list.innerHTML = '<li>Bob</li><li>Anna Paid</li>' }, 1600);
</script>`;

await test('a step waits for a row that comes later, and for one that is drawn again', () =>
  onHtml(DRAWN_LATER, ({ play }) => play('see "Paid" in "Anna"', 'not see "Open" in "Anna"')));

await test('type and choose take the field in the row', () =>
  onHtml(`<ul>${['Bob', 'Anna'].map((who) => `<li id="${who}">${who} <input aria-label="Amount"><select aria-label="Size"><option>S</option><option>L</option></select></li>`).join('')}</ul>`, async ({ page, play }) => {
    await play('type "5" into "Amount" in "Anna"', 'choose "L" from "Size" in "Anna"');
    assert.deepEqual(await page.locator('input, select').evaluateAll((fields) => fields.map((field) => (field instanceof HTMLInputElement || field instanceof HTMLSelectElement ? field.value : ''))), ['', 'S', '5', 'L']);
  }));

await test('the clip shows the whole row', () =>
  onHtml('<ul><li style="width:600px;height:80px">Anna <button>Remove</button></li></ul>', async ({ spots, play }) => {
    for (const step of ['click "Remove" in "Anna"', 'see "Remove" in "Anna"']) {
      spots.length = 0;
      await play(step);
      assert.ok(spots.some(({ width, height }) => width === 600 && height === 80), step);
    }
  }));

await test('a step in another row lets go of the one before', () =>
  onHtml('<ul><li>Bob <button>Edit</button></li><li>Anna <button>Edit</button></li></ul>', async ({ page, play }) => {
    await play('click "Edit" in "Anna"', 'click "Edit" in "Bob"');
    assert.deepEqual(await markedRow(page).allInnerTexts(), ['Bob Edit']);
  }));
