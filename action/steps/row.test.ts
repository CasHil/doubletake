import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from '../fixture/play.ts';
import { markedRow } from './find-row.ts';

const DONE = `onclick="document.title = this.closest('[data-who]').dataset.who"`;
const button = `<button ${DONE}>Remove</button>`;
const LISTS: [kind: string, list: (row: (who: string, says: string) => string) => string, row: (who: string, says: string) => string][] = [
  ['a table', (row) => `<table>${row('Bob', 'Paid')}${row('Anna', 'Open')}</table>`, (who, says) => `<tr data-who="${who}"><td>${who}</td><td>${says}</td><td>${button}</td></tr>`],
  ['a list', (row) => `<ul>${row('Bob', 'Paid')}${row('Anna', 'Open')}</ul>`, (who, says) => `<li data-who="${who}">${who}: ${says} ${button}</li>`],
  ['cards without a role', (row) => `<div>${row('Bob', 'Paid')}${row('Anna', 'Open')}</div>`, (who, says) => `<div class="card ${who}" data-who="${who}"><h3>${who}</h3><p>${says}</p>${button}</div>`],
  ['rows of cells in a row', (row) => `<div>${row('Bob', 'Paid')}${row('Anna', 'Open')}</div>`, (who, says) => `<div class="row" data-who="${who}" style="display:flex"><div class="cell">${who}</div><div class="cell">${says}</div><div class="cell">${button}</div></div>`],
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
  const others = ['<section><ul><li>Anna</li><li>Bob <b>Paid</b></li></ul></section><section><ul><li>Cas</li></ul></section>', '<div><div class="row"><h3>Anna</h3></div><div class="row"><h3>Bob</h3> <b>Paid</b></div></div>'];
  await Promise.all(others.map((html) => onHtml(html, ({ play }) => assert.rejects(play('see "Paid" in "Anna"'), /in the row or card with "Anna", but it isn't there, only "Anna/, html))));
});

await test('a step that cannot tell which row is meant says so', async () => {
  const twice = '<ul><li>Anna <button>Remove</button></li><li>Anna</li></ul>';
  const unclear: [html: string, step: string, why: RegExp][] = [
    ...['click "Remove" in "Anna"', 'see "Remove" in "Anna"', 'not see "Paid" in "Anna"'].map((step): [string, string, RegExp] => [twice, step, /2 rows or cards say "Anna", so it isn't clear which one is meant/]),
    ['<section><div>Anna</div><div>Open</div></section><section><div>Bob</div><div>Paid</div></section>', 'not see "Open" in "Anna"', /It isn't clear where the row or card with "Anna" ends\. Give it a role/],
    ['<ul><li>Bob</li></ul>', 'not see "Paid" in "Anna"', /No row or card says "Anna"/],
    ['<h1>Anna</h1><button>Remove</button>', 'click "Remove" in "Anna"', /"Anna" is on the page, but not in something that Doubletake sees as a row or card/],
    ['<dl><dt>Anna</dt><dd>Open</dd><dt>Bob</dt><dd>Paid</dd></dl>', 'see "Paid" in "Anna"', /not in something that Doubletake sees as a row/],
    ['<ul><li>Anna <button>Edit</button></li></ul>', 'click "Remove" in "Anna"', /Nothing in the row or card with "Anna" says "Remove"\. It says "Anna Edit"/],
  ];
  await Promise.all(unclear.map(([html, step, why]) => onHtml(html, ({ play }) => assert.rejects(play(step), why, step))));
});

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
    for (const step of ['click "Remove" in "Anna"', 'see "Remove" in "Anna"', 'not see "Paid" in "Anna"']) {
      spots.length = 0;
      await play(step);
      assert.ok(spots.some(({ width, height }) => width === 600 && height === 80), step);
    }
  }));

const FAR_DOWN = '<div style="height:3000px"></div><ul><li>Bob</li><li id="anna" style="width:600px;height:80px">Anna</li></ul>';

await test('a row further down the page comes into view before "not see" holds', () =>
  onHtml(FAR_DOWN, async ({ page, spots, play }) => {
    await play('not see "Paid" in "Anna"');
    const { height: screen } = page.viewportSize() ?? { height: 0 };
    assert.ok(spots.some(({ y, width, height }) => width === 600 && y >= 0 && y + height <= screen));
  }));

await test('"not see" fails when the text comes once the row is in view', () =>
  onHtml(`${FAR_DOWN}<script>new IntersectionObserver(([row]) => { if (row.isIntersecting) anna.textContent = 'Anna Paid'; }).observe(anna)</script>`, ({ play }) =>
    assert.rejects(play('not see "Paid" in "Anna"'), /Expected not to see "Paid" in the row or card with "Anna", but it is there/)));

await test('a step in another row lets go of the one before, also in a web component', () =>
  onHtml('<main></main>', async ({ page, play }) => {
    const list = '<ul><li>Bob <button>Edit</button></li><li>Anna, paid <button>Edit</button></li></ul>';
    for (const html of [list, `<div><template shadowrootmode="open">${list}</template></div>`]) {
      await page.locator('main').evaluate((main, inside) => { main.setHTMLUnsafe(inside); }, html);
      await play('click "Edit" in "Anna"', 'not see "Paid" in "Bob"', 'click "Edit" in "Bob"');
      assert.deepEqual(await markedRow(page).allInnerTexts(), ['Bob Edit']);
    }
  }));

const framed = (text: string): string => `<iframe srcdoc="<p>${text}</p>"></iframe>`;
const slotted = (text: string): string => `<div><template shadowrootmode="open"><article><slot></slot></article></template>${text}</div>`;
const SHOWN: [kind: string, item: (who: string, says: string) => string][] = [
  ['a frame', (who, says) => `<article>${who} ${framed(says)}</article>`],
  ['a web component', (who, says) => slotted(`<h3>${who}</h3><p>${says}</p>`)],
];

await test('what a frame or a web component shows in a row counts for that row alone', async () => {
  await Promise.all(SHOWN.map(([kind, item]) => onHtml('<main></main>', async ({ page, play }) => {
    await page.locator('main').evaluate((main, html) => { main.setHTMLUnsafe(html); }, item('Bob', 'Open') + item('Anna', 'Paid'));
    await play('see "Paid" in "Anna"', 'not see "Paid" in "Bob"');
    await assert.rejects(play('not see "Paid" in "Anna"'), /Expected not to see "Paid" in the row or card with "Anna", but it is there/, kind);
    await assert.rejects(play('see "Paid" in "Bob"'), /Expected to see "Paid" in the row or card with "Bob"/, kind);
  })));
});

const REDRAWN = `<div style="height:3000px"></div><div id="list"></div><script>
  const draw = () => { list.innerHTML = \`<ul><li>Bob</li><li data-who="Anna">Anna, paid ${button}</li></ul>\`; };
  draw();
  addEventListener('scroll', () => setTimeout(draw, 200), { once: true });
</script>`;

await test('a row that the app draws again during a step is found again', async () => {
  await Promise.all(['see "paid" in "Anna"', 'not see "Open" in "Anna"', 'hover "Remove" in "Anna"'].map((step) => onHtml(REDRAWN, ({ play }) => assert.doesNotReject(play(step), step))));
  await onHtml(REDRAWN, async ({ page, play }) => {
    await play('click "Remove" in "Anna"');
    assert.equal(await page.title(), 'Anna');
  });
});

await test('a row without a box of its own is shown by what is in it', () =>
  onHtml(`<div style="height:3000px"></div><div style="display:grid">${['Bob', 'Anna'].map((who) => `<div role="row" style="display:contents"><b>${who}</b><i>Open</i></div>`).join('<hr style="height:2000px">')}</div>`, async ({ page, spots, play }) => {
    await play('not see "Paid" in "Anna"');
    const { height: screen } = page.viewportSize() ?? { height: 0 };
    assert.ok(spots.some(({ y, width, height }) => width > 0 && height > 0 && y >= 0 && y + height <= screen));
  }));
