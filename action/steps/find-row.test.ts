import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from '../fixture/play.ts';
import { findRows, markedRow } from './find-row.ts';

type Item = (who: string, says: string) => string;
type List = (item: (who: string, says: string) => string) => string;

const button = '<button>Remove</button>';
const inA = (open: string, close: string): List => (item) => `${open}${item('Bob', 'Paid')}${item('Anna', 'Open')}${close}`;
const FOUND: [kind: string, list: List, item: Item][] = [
  ['a table', inA('<table>', '</table>'), (who, says) => `<tr data-who="${who}"><td>${who}</td><td>${says}</td><td>${button}</td></tr>`],
  ['a list', inA('<ul>', '</ul>'), (who, says) => `<li data-who="${who}">${who}: ${says} ${button}</li>`],
  ['one item with cells', (item) => `<ul>${item('Anna', 'Open')}</ul>`, (who, says) => `<li data-who="${who}" style="display:flex"><div>${who}</div><div><span>${says}</span> ${button}</div></li>`],
  ['items with a line for each thing', inA('<ul>', '</ul>'), (who, says) => `<li data-who="${who}"><div>${who}</div><div>${says}</div></li>`],
  ['cards without a role', inA('<div>', '</div>'), (who, says) => `<div class="card ${who}" data-who="${who}"><h3>${who}</h3><p>${says}</p>${button}</div>`],
  ['rows of cells', inA('<div>', '</div>'), (who, says) => `<div class="row" data-who="${who}" style="display:flex"><div class="cell">${who}</div><div class="cell">${says}</div><div class="cell">${button}</div></div>`],
  ['rows of cells that hold two things', inA('<div>', '</div>'), (who, says) => `<div data-who="${who}" style="display:flex;gap:20px"><div>${who}</div><div><span>${says}</span> ${button}</div></div>`],
  ['a grid with columns', inA('<div>', '</div>'), (who, says) => `<div class="row" data-who="${who}" style="display:flex"><div class="col">${who}</div><div class="col">${says} ${button}</div></div>`],
  ['cards beside each other in rows', (item) => `<div><div class="row" style="display:flex">${item('Bob', 'Paid')}${item('Anna', 'Open')}</div><div class="row" style="display:flex">${item('Cas', 'Paid')}${item('Dian', 'Open')}</div></div>`, (who, says) => `<div class="card" data-who="${who}"><b class="name">${who}</b> <i>${says}</i>${says === 'Paid' ? button : ''}</div>`],
  ['cards in the columns of a board', (item) => `<div style="display:flex"><div class="column"><b>To do</b>${item('Bob', 'Paid')}${item('Anna', 'Open')}</div><div class="column"><b>Done</b>${item('Cas', 'Paid')}</div></div>`, (who, says) => `<div class="card" data-who="${who}"><b>${who}</b> <i>${says}</i></div>`],
  ['cards in the columns of a table', (item) => `<table><tr><td><div>${item('Bob', 'Paid')}</div></td><td><div>${item('Anna', 'Open')}</div></td></tr></table>`, (who, says) => `<div class="card" data-who="${who}"><b>${who}</b> <i>${says}</i> ${button}</div>`],
  ['a table with a box in every cell', inA('<table>', '</table>'), (who, says) => `<tr data-who="${who}"><td><div class="cell"><b>${who}</b><small>${who}@example.com</small></div></td><td><div class="cell">${says} ${button}</div></td></tr>`],
  ['a card next to one that is still empty', (item) => `<div style="display:flex">${item('Anna', 'Open')}<div class="card"><h3>Cas</h3></div></div>`, (who, says) => `<div class="card" data-who="${who}"><h3>${who}</h3><p>${says}</p>${button}</div>`],
  ['cards next to a menu with the same name', inA('<nav><ul><li>Anna</li></ul></nav><div>', '</div>'), (who, says) => `<article data-who="${who}"><b>${who}</b> ${says} ${button}</article>`],
];

await test('the row or card that says a name is the whole one, and nothing else', async () => {
  await Promise.all(FOUND.map(([kind, list, item]) => onHtml(list(item), async ({ page }) => {
    assert.equal(await findRows(page, 'Anna'), 1, kind);
    assert.equal(await markedRow(page).getAttribute('data-who', { timeout: 1000 }), 'Anna', kind);
  })));
});

const part = (text: string): string => `<div class="part">${text}</div>`;
const UNCLEAR: [kind: string, html: string, rows: number | 'unclear'][] = [
  ['two rows', '<ul><li>Anna</li><li>Anna</li></ul>', 2],
  ['no row', '<h1>Anna</h1>', 0],
  ['terms with an explanation', '<dl><dt>Anna</dt><dd>Open</dd><dt>Bob</dt><dd>Paid</dd></dl>', 0],
  ['a card with a top and a bottom', ['Bob', 'Anna'].map((who) => `<div class="card">${part(`<b>${who}</b> <small>€20</small>`)}${part(`<span>Paid</span> ${button}`)}</div>`).join(''), 'unclear'],
  ['a line that is the only one', `<div style="display:flex"><div>Anna</div><div><span>Paid</span> ${button}</div></div>`, 'unclear'],
  ['a card that is the only one', `<div class="card">${part('<h3>Anna</h3>')}${part(`Paid ${button}`)}</div>`, 'unclear'],
  ['a card with a heading in every part', ['Bob', 'Anna'].map((who) => `<div class="card">${part(`<h3>${who}</h3>`)}${part(`<h4>State</h4>Paid ${button}`)}</div>`).join(''), 'unclear'],
  ['a board of items with plain cards', '<ul style="display:flex"><li><div>Bob</div><div>Anna</div></li><li><div>Cas</div></li></ul>', 'unclear'],
  ['a card whose top only says the name', ['Bob', 'Anna'].map((who) => `<div class="card">${part(who)}${part(`Paid ${button}`)}</div>`).join(''), 'unclear'],
];

await test('when it is not clear which row says a name, no row is taken', async () => {
  await Promise.all(UNCLEAR.map(([kind, html, rows]) => onHtml(html, async ({ page }) => {
    assert.equal(await findRows(page, 'Anna'), rows, kind);
    assert.equal(await markedRow(page).count(), 0, kind);
  })));
});

await test('a row with exactly that name goes before one with a longer name', () =>
  onHtml('<ul><li><i>Anna Smith</i> Paid</li><li><i>Anna</i> Open</li></ul>', async ({ page }) => {
    for (const [name, row] of [['Anna', 'Anna Open'], ['Anna Smith', 'Anna Smith Paid']] as const) {
      assert.equal(await findRows(page, name), 1);
      assert.deepEqual(await markedRow(page).allInnerTexts(), [row]);
    }
  }));

const inShadow = (html: string): string => `<div id="host"><template shadowrootmode="open">${html}</template></div>`;

await test('a row in a web component is found, and let go of', () =>
  onHtml('<main></main>', async ({ page }) => {
    const lists = ['<ul><li>Bob Paid</li><li>Anna Open</li></ul>', '<div class="card"><h3>Bob</h3>Paid</div><div class="card"><h3>Anna</h3>Open</div>'];
    for (const list of lists) {
      await page.locator('main').evaluate((main, html) => { main.setHTMLUnsafe(html); }, inShadow(list));
      for (const [name, rows] of [['Anna', 1], ['Bob', 1], ['Cas', 0]] as const) {
        assert.equal(await findRows(page, name), rows, list);
        assert.equal(await markedRow(page).count(), rows, list);
        if (rows === 1) assert.match(await markedRow(page).innerText(), new RegExp(name));
      }
    }
  }));

const card = (who: string, says: string): string => `<div data-who="${who}"><template shadowrootmode="open"><article><slot></slot></article></template><h3>${who}</h3><p>${says}</p></div>`;
const cardWithItsOwnName = (who: string, says: string): string => `<div><template shadowrootmode="open"><article><h3>${who}</h3><slot></slot></article></template><p>${says}</p></div>`;

await test('a row holds all that it shows, also what a web component gets from outside', () =>
  onHtml('<main></main>', async ({ page }) => {
    const show = (made: typeof card): Promise<void> => page.locator('main').evaluate((main, html) => { main.setHTMLUnsafe(html); }, made('Bob', 'Paid') + made('Anna', 'Open'));
    await show(card);
    assert.equal(await findRows(page, 'Anna'), 1);
    assert.equal(await markedRow(page).getAttribute('data-who'), 'Anna');
    await show(cardWithItsOwnName);
    assert.equal(await findRows(page, 'Anna'), 'unclear');
  }));
