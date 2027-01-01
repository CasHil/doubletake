import assert from 'node:assert/strict';
import test from 'node:test';
import { onHtml } from '../fixture/play.ts';
import { scrollLess } from './steps.ts';

const COLUMNS = '<div style="display:flex">COLUMNS</div>';
const column = (name: string, cards: string): string => `<div class="column" style="width:200px;height:300px"><h2>${name}</h2>${cards}</div>`;
const card = (name: string, inside = name): string => `<div class="card" draggable="true" id="${name}" style="padding:30px">${inside}</div>`;
const boardWith = (cards: string): string => COLUMNS.replace('COLUMNS', column('Open', cards) + column('Paid', ''));
const DROPS = `<script>
  let held = null;
  addEventListener('dragstart', ({ target }) => { held = target.id ? target : null; });
  for (const column of document.querySelectorAll('.column')) {
    column.addEventListener('dragover', (event) => event.preventDefault());
    column.addEventListener('drop', () => { if (held) column.append(held); });
  }
</script>`;
const POINTER = `<script>
  let held = null;
  document.querySelectorAll('.card').forEach((card) => { card.draggable = false; card.onpointerdown = () => { held = card; }; });
  addEventListener('pointermove', ({ clientX, clientY }) => { if (held) held.style.cssText = 'pointer-events:none;position:fixed;left:' + clientX + 'px;top:' + clientY + 'px'; });
  addEventListener('pointerup', ({ clientX, clientY }) => { document.elementFromPoint(clientX, clientY)?.closest('.column')?.append(held); held.style.cssText = ''; });
</script>`;

await test('a drag takes a card to another column, however the page listens', async () => {
  const cards = card('Bob') + card('Anna');
  await Promise.all([DROPS, POINTER].map((script) => onHtml(boardWith(cards) + script, ({ play }) => play('drag "Anna" to "Paid"', 'see "Anna" in "Paid"', 'see "Bob" in "Open"', 'not see "Anna" in "Open"'))));
});

await test('in a demo video a drag only scrolls when one of its ends is out of view or covered', async () => {
  const bar = '<header style="position:fixed;inset:0 0 auto;height:90px;background:#eee">Bar</header>';
  for (const [above, moves] of [['<p style="height:420px"></p>', false], ['<p style="height:3000px"></p>', true], [`${bar}<p style="height:10px"></p>`, true]] as const) {
    await onHtml(`${above}${boardWith(card('Anna'))}<p style="height:3000px"></p>${DROPS}`, async ({ page, play }) => {
      if (moves && above.includes('fixed')) await page.evaluate(() => { scrollTo(0, 40); });
      const start = await page.evaluate(() => scrollY);
      scrollLess(page);
      await play('drag "Anna" to "Paid"', 'see "Anna" in "Paid"');
      assert.equal(await page.evaluate(() => scrollY) !== start, moves, above);
    });
  }
});

await test('a card whose name is a link is taken by the card, not by the link', () =>
  onHtml(boardWith(card('Anna', '<a href="#">Anna</a>')) + DROPS, ({ play }) => play('drag "Anna" to "Paid"', 'see "Anna" in "Paid"')));

await test('a drag that nothing listens to leaves the page as it is', () =>
  onHtml(boardWith(card('Anna')), ({ play }) => assert.rejects(play('drag "Anna" to "Paid"', 'see "Anna" in "Paid"'), /Expected to see "Anna" in the row or card with "Paid"/)));

await test('a drag that is not clear says why', async () => {
  const unclear: [html: string, step: string, why: RegExp][] = [
    [boardWith(card('Anna') + card('Anna')), 'drag "Anna" to "Paid"', /2 things say "Anna", so it isn't clear which one/],
    [boardWith(card('Anna')), 'drag "Cas" to "Paid"', /Nothing on the page says "Cas"/],
    ['<p>Anna</p><p>Paid</p><p>Paid</p>', 'drag "Anna" to "Paid"', /2 things say "Paid"/],
    [`${card('Anna')}<p style="margin-top:3000px">Paid</p>`, 'drag "Anna" to "Paid"', /don't fit on the screen together/],
  ];
  await Promise.all(unclear.map(([html, step, why]) => onHtml(html, ({ play }) => assert.rejects(play(step), why, step))));
});

await test('a heading goes before a card that says the same', () =>
  onHtml(boardWith(card('Bob', 'Bob <b>Paid</b>') + card('Anna')) + DROPS, ({ play }) => play('drag "Anna" to "Paid"', 'see "Bob" in "Open"', 'not see "Anna" in "Open"')));

const REDRAWN = `<div id="board"></div><script>
  let held = '';
  const draw = (cards) => { board.innerHTML = \`${boardWith('CARDS')}\`.replace('CARDS', cards); };
  draw('${card('Bob') + card('Anna')}');
  addEventListener('mousemove', () => setTimeout(() => draw('${card('Anna') + card('Bob')}'), 50), { once: true });
  addEventListener('dragstart', ({ target }) => { held = target.id; });
  addEventListener('dragover', (event) => event.preventDefault());
  addEventListener('drop', ({ target }) => { target.closest('.column')?.append(document.getElementById(held)); });
</script>`;

await test('a card that the app draws again on the way is found again', () =>
  onHtml(REDRAWN, ({ play }) => play('drag "Anna" to "Paid"', 'see "Anna" in "Paid"', 'see "Bob" in "Open"')));
