import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { withBrowser } from '../action/browser/launch.ts';
import { watchFrames } from '../action/browser/page.ts';
import { withApp } from '../action/fixture/app.ts';
import { parseCriteria, parseStep } from '../format/criteria.ts';
import { translate, type Typing } from './code.ts';
import { fileName, testFile } from './file.ts';
import { quote } from './quote.ts';
import { runTest } from './run.ts';

await test('a line does what the step does, or the step is refused', async () => {
  await withBrowser(async (browser) => {
    const page = await browser.newPage();
    const line = async (source: string, typing: Typing = 'fill'): Promise<string> => {
      const step = parseStep(source);
      assert.ok(!('error' in step));
      return (await translate(page, step, { origin: 'http://localhost', typing })).join('\n');
    };
    await page.setContent('<button>Save</button><button>Save all</button><p hidden>Done</p><p>Done</p><p>Done</p>');
    assert.equal(await line('click "Save"'), "await page.getByRole('button', { name: 'Save', exact: true }).click();");
    assert.equal(await line('click "Done"'), "await page.getByText('Done', { exact: true }).filter({ visible: true }).first().click();");
    assert.equal(await line('see "Done"'), "await expect(page.getByText('Done').filter({ visible: true }).first()).toBeVisible();");
    await page.setContent('<label>Name <input></label><label>City <input value="Old "></label><p onclick="email.focus()">Your email</p><input id="email">');
    assert.equal(await line('type "Ann" into "Name"'), "await page.getByLabel('Name').fill('Ann');");
    assert.equal(await line('type "Town" into "City"'), "await page.getByLabel('City').fill('Town');");
    assert.equal(await line('type "a@b.c" into "Your email"'), "await page.getByText('Your email').click();\nawait page.locator(':focus').and(page.locator('input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio], [type=file]), textarea, select, [contenteditable]')).waitFor();\nawait page.keyboard.press('ControlOrMeta+a');\nawait page.keyboard.type('a@b.c');");
    await page.setContent('<label>Search <input></label><p style="background:url(data:hero);height:9px"></p>');
    assert.equal(await line('type "tea" into "Search"', 'keys'), "await page.getByLabel('Search').click();\nawait page.keyboard.press('ControlOrMeta+a');\nawait page.keyboard.type('tea');");
    assert.equal(await line('type "" into "Search"', 'keys'), "await page.getByLabel('Search').click();\nawait page.keyboard.press('ControlOrMeta+a');\nawait page.keyboard.press('Delete');");
    await page.setContent('<label>City <input value="Old"></label><input type="date" aria-label="Due"><input placeholder="Name"><label>Size <select><option>S</option><option>L</option></select></label>');
    assert.equal(await line('type "Town" into "City"', 'keys'), "await page.getByLabel('City').click();\nawait page.keyboard.press('ControlOrMeta+a');\nawait page.keyboard.type('Town');");
    assert.equal(await line('type "2026-12-31" into "Due"', 'keys'), "await page.getByLabel('Due').fill('2026-12-31');");
    assert.equal(await line('type "Ann" into "Name"'), "await page.getByPlaceholder('Name').fill('Ann');");
    assert.equal(await line('choose "L" from "Size"'), "await page.getByRole('combobox', { name: 'Size' }).selectOption({ label: 'L' });");
    await page.setContent('<button aria-label="Search">Go</button><input aria-label="Search"><button aria-label="Size">x</button><select aria-label="Size"><option>S</option></select>');
    assert.equal(await line('type "tea" into "Search"'), "await page.getByLabel('Search').and(page.locator('input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio], [type=file]), textarea, select, [contenteditable]')).fill('tea');");
    assert.match(await line('choose "S" from "Size"'), /^await page\.getByLabel\('Size'\)\.and\(page\.locator\(.*\)\)\.selectOption/);
    await page.setContent('<i aria-label="Search" hidden></i><i aria-label="Search" style="display:block;height:9px" onclick="inside.focus()"></i><input id="inside"><input aria-label="Search the shop" hidden>');
    assert.equal(await line('type "tea" into "Search"'), "await page.getByLabel('Search', { exact: true }).filter({ visible: true }).click();\nawait page.locator(':focus').and(page.locator('input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio], [type=file]), textarea, select, [contenteditable]')).waitFor();\nawait page.keyboard.press('ControlOrMeta+a');\nawait page.keyboard.type('tea');");
    assert.equal(await page.locator('#inside').inputValue(), 'tea');
    await page.setContent('<div aria-label="Search" onclick="shop.focus()">Go</div><input id="shop" value="old"><div aria-label="Search" hidden>x</div>');
    assert.equal(await line('type "tea" into "Search"', 'keys'), "await page.getByLabel('Search', { exact: true }).filter({ visible: true }).click();\nawait page.locator(':focus').and(page.locator('input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio], [type=file]), textarea, select, [contenteditable]')).waitFor();\nawait page.keyboard.press('ControlOrMeta+a');\nawait page.keyboard.type('tea');");
    await page.setContent('<div contenteditable aria-label="Note">Old</div>');
    assert.equal(await line('type "New" into "Note"'), "await page.getByLabel('Note').fill('New');");
    await page.setContent('<label>Username <input></label><label>Name * <input></label>');
    assert.equal(await line('type "Ann" into "Name"'), String.raw`await page.getByLabel(/^[^\p{L}\p{N}]*Name[^\p{L}\p{N}]*$/iu).fill('Ann');`);
    await page.setContent('<button>Save</button><dialog><button>Save</button></dialog><script>document.querySelector("dialog").showModal()</script>');
    assert.equal(await line('click "Save"'), "await page.getByRole('button', { name: 'Save', exact: true }).filter({ visible: true }).nth(1).click();");
    assert.equal(await line('press "Control+K"'), "await page.keyboard.press('Control+k');");
    await page.setContent('<label for="b">Search</label><button id="b">…</button>');
    await assert.rejects(line('type "tea" into "Search"'), /"Search" is a button or a link/);
    await page.setContent('<p>Loading…</p><iframe srcdoc="<p>Deep</p>"></iframe>');
    assert.equal(await line('see "Loading..."'), String.raw`await expect(page.getByText(/Loading(?:\u2026|\.{3})/iu)).toBeVisible();`);
    await assert.rejects(line('see "Deep"'), /it is inside a frame/);
    assert.match(await line('not see "Gone"'), /\nfor \(const frame of page\.frames\(\)\.filter\(\(one\) => one\.url\(\)\)\) await expect\(frame\.getByText\('Gone'\)\.filter\({ visible: true }\)\)\.toHaveCount\(0\);$/);
    await page.setContent('<label>Note <textarea>Paris</textarea></label>');
    assert.equal(await line('see "Paris"'), "await expect(page.getByText('Paris')).toBeVisible();");
    await page.getByRole('textbox').fill('Rome');
    await assert.rejects(line('see "Rome"'), /typed in a text area/);
    assert.match(await line('not see "Paris"'), /getByText\('Paris'\)\.and\(\w+\.locator\(':not\(textarea\)'\)\)/);
    await page.setContent('<style>p::before { content: "Sold out" }</style><p>Tea</p>');
    await assert.rejects(line('see "Sold out"'), /a stylesheet adds that text/);
    await page.setContent('<p hidden>Loading...</p><p>Loading…</p>');
    assert.equal(await line('see "Loading..."'), String.raw`await expect(page.getByText(/Loading(?:\u2026|\.{3})/iu).filter({ visible: true }).first()).toBeVisible();`);
    await page.setContent('<p>Sa&shy;ving…</p>');
    assert.match(await line('see "Saving..."'), /u00ad/);
    await page.setContent('<p style="background:url(data:hero);height:9px"></p>');
    await assert.rejects(line('see picture "hero"'), /Can't translate `see picture "hero"`/);
  });
});

await test('a line for a step in a row or card finds that row', async () => {
  await withBrowser(async (browser) => {
    const page = await browser.newPage();
    const line = async (source: string): Promise<string> => {
      const step = parseStep(source);
      assert.ok(!('error' in step));
      return (await translate(page, step, { origin: 'http://localhost', typing: 'fill' })).join('\n');
    };
    await page.setContent('<ul><li>Bob <button>Remove</button></li><li>Anna, open <button>Remove</button> <input aria-label="Amount"></li></ul>');
    assert.equal(await line('click "Remove" in "Anna"'), "await page.getByRole('listitem').filter({ hasText: 'Anna' }).getByRole('button', { name: 'Remove' }).click();");
    assert.equal(await line('type "5" into "Amount" in "Anna"'), "await page.getByRole('listitem').filter({ hasText: 'Anna' }).getByLabel('Amount').fill('5');");
    assert.equal(await line('see "Open" in "Anna"'), "await expect(page.getByRole('listitem').filter({ hasText: 'Anna' }).getByText('Open').filter({ visible: true }).first()).toBeVisible();");
    assert.equal(await line('click "open" in "Anna"'), "await page.getByRole('listitem').filter({ hasText: 'Anna' }).getByText('open').click();");
    await page.setContent('<button disabled>Send</button><label><input type="checkbox" checked>Gift</label><div role="tab" aria-checked="" aria-selected="true">Notes</div><select><option>S</option><option selected>L</option></select><input aria-label="Name">');
    assert.equal(await line('see "Send" disabled'), "await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled();");
    assert.equal(await line('see "Gift" selected'), "await expect(page.getByLabel('Gift')).toBeChecked();");
    assert.equal(await line('see "Notes" selected'), "await expect(page.getByText('Notes')).toHaveAttribute('aria-selected', 'true');");
    await page.getByRole('tab').evaluate((tab) => { tab.innerHTML = '<span>Notes</span>'; tab.tabIndex = 0; tab.focus(); });
    assert.equal(await line('see "Notes" selected'), `await expect(page.getByText('Notes').locator('xpath=ancestor-or-self::*[@aria-selected or @aria-checked or @aria-pressed or @aria-current][1]')).toHaveAttribute('aria-selected', 'true');`);
    assert.match(await line('see "Notes" focused'), /getByText\('Notes'\)\.locator\('xpath=ancestor-or-self::.+\[1\]'\)\)\.toBeFocused\(\);$/);
    assert.match(await line('see "L" selected'), /^await expect\(page\.locator\('select'\)\.filter\(.*option:checked.*\)\.first\(\)\)\.toBeVisible\(\);$/);
    await page.getByRole('tab').evaluate((tab) => { tab.ariaDisabled = 'true'; });
    assert.equal(await line('see "Notes" disabled'), `await expect(page.getByText('Notes').locator('xpath=ancestor-or-self::*[@aria-disabled="true"][1]')).toHaveAttribute('aria-disabled', 'true');`);
    await page.getByLabel('Name').focus();
    assert.equal(await line('see "Name" focused'), "await expect(page.getByLabel('Name')).toBeFocused();");
    await page.setContent('<ul><li>Bob</li><li>Anna <textarea>Draft</textarea></li></ul>');
    await page.getByRole('textbox').fill('Final');
    assert.match(await line('not see "Draft" in "Anna"'), /getByText\('Draft'\)\.and\(page\.locator\(':not\(textarea\)'\)\)/);
    await page.setContent('<ul><li>Bob’s <button>Remove</button></li><li>Anna’s order <button>Remove</button></li></ul>');
    assert.match(await line('click "Remove" in "Anna\'s order"'), /getByRole\('listitem'\)\.filter\({ hasText: \/A.+\/iu }\)/);
    await page.setContent('<ul><li><b>Anna’s</b> <button>Remove</button></li><li><b>Anna’s sister</b> <button>Remove</button></li></ul>');
    assert.match(await line('click "Remove" in "Anna\'s"'), /getByRole\('listitem'\)\.filter\({ has: page\.getByText\(\/\^.+\$\/u, { exact: true }\) }\)/);
    await page.setContent('<div class="card"><b>Anna</b> <button>Remove</button></div><div class="card"><b>Annabel</b> <button>Remove</button></div>');
    assert.equal(await line('click "Remove" in "Anna"'), "await page.locator('div.card').filter({ has: page.getByText('Anna', { exact: true }) }).getByRole('button', { name: 'Remove' }).click();");
    const next = async (anna: string, other: string): Promise<string> => page.setContent(`<ul><li>${other}<button>Remove</button></li><li>${anna}<button>Remove</button></li></ul>`).then(() => line('click "Remove" in "Anna"'));
    for (const other of ['Annabel', 'Joanna', 'Bob owes Anna']) assert.equal(await next('Anna', other), `await page.getByRole('listitem').locator('xpath=self::*[text()[normalize-space()="Anna"]]').getByRole('button', { name: 'Remove' }).click();`);
    assert.match(await next('Anna, open ', 'Annabel'), /getByRole\('listitem'\)\.filter\({ hasText: \/.+Anna.+\/u }\)/);
    await page.setContent('<div><b>Anna</b> <button>Remove</button></div><div><b>Bob</b> <button>Remove</button></div>');
    await assert.rejects(line('click "Remove" in "Anna"'), /no short way to find that row or card/);
  });
});

const LINE = /^await expect\((.+)\)\.(toBeVisible|toHaveCount)\((0?)\);$/;

async function holds(page: Page, line: string): Promise<boolean> {
  const [, code = '', check] = LINE.exec(line) ?? [];
  const count: unknown = await runInNewContext(`${code}.count()`, { page });
  return check === 'toBeVisible' ? count === 1 : count === 0;
}

const IN_A_LIST = (anna: string): string => `<ul><li>Bob <b>Paid</b></li><li>Anna ${anna}</li></ul>`;
const HIDDEN = '<select><option>Open</option><option>Paid</option></select>';
const component = (text: string): string => `<div><template shadowrootmode="open"><i>${text}</i></template></div>`;

await test('the lines for a row read what a visitor sees in it', async () => {
  const cases: [step: string, holdsOn: string, failsOn: string][] = [
    ['see "Paid" in "Anna"', `${HIDDEN}<b>Paid</b>`, HIDDEN],
    ['see "Paid" in "Anna"', component('Paid'), component('Open')],
    ['not see "Paid" in "Anna"', HIDDEN, `${HIDDEN}<b>Paid</b>`],
    ['not see "Paid" in "Anna"', component('Open'), component('Paid')],
    ['not see "Paid" in "Anna"', 'open', 'paid'],
    ['not see "Paid" in "Anna"', '<textarea></textarea>', '<textarea>Paid</textarea>'],
  ];
  await withBrowser(async (browser) => {
    const page = await browser.newPage();
    const show = (anna: string): Promise<void> => page.setContent('<main></main>').then(() => page.locator('main').evaluate((main, html) => { main.setHTMLUnsafe(html); }, IN_A_LIST(anna)));
    for (const [source, holdsOn, failsOn] of cases) {
      const step = parseStep(source);
      assert.ok(!('error' in step));
      await show(holdsOn);
      const lines = (await translate(page, step, { origin: 'http://localhost', typing: 'fill' })).join('\n').split('\n').filter((line) => LINE.test(line));
      const all = async (): Promise<boolean> => (await Promise.all(lines.map((line) => holds(page, line)))).every(Boolean);
      assert.ok(await all(), `${source} on ${holdsOn}`);
      await show(failsOn);
      assert.equal(await all(), false, `${source} on ${failsOn}`);
    }
  });
});

await test('text from a pull request stays text', () => {
  for (const text of ["it's", 'say "hi"', 'back\\slash', "a\\'b", 'a\\"b', "'); process.exit(); ('", '${1}`', 'a\nb', '\u2028']) {
    assert.equal(runInNewContext(quote(text)), text);
  }
  assert.equal(fileName('../../Über: the "café" page', 1), 'uber-the-cafe-page.spec.ts');
  assert.equal(fileName('価格', 2), 'criterion-2.spec.ts');
  assert.ok(fileName('long '.repeat(40), 1).length < 70);
});

await test('a "not see" in a row gives no test when the page had a frame, also when it went away', () =>
  withBrowser(async (browser) => {
    const page = await browser.newPage();
    watchFrames(page);
    const step = parseStep('not see "Old banner" in "Anna"');
    assert.ok(!('error' in step));
    const make = (): Promise<string[]> => translate(page, step, { origin: 'http://localhost', typing: 'fill' });
    await page.setContent('<ul><li>Bob</li><li>Anna</li></ul>');
    assert.match((await make()).join('\n'), /toHaveCount\(0\)/);
    await page.locator('li').last().evaluate((row) => new Promise((resolve) => {
      const frame = Object.assign(document.createElement('iframe'), { srcdoc: 'Old banner', onload: () => { frame.remove(); resolve(null); } });
      row.append(frame);
    }));
    await assert.rejects(make(), /the page had a frame, and that test wouldn't look in it/);
  }));

await test('the file sets the browser up the way the criterion asks', () => {
  const [criterion] = parseCriteria('## Criteria\n\n1. A title\n   Given /account (phone, dark, nl, kept)\n   - Then see "Hello"\n').criteria;
  assert.ok(criterion);
  assert.equal(testFile({ criterion, lines: ['done();'], answersOk: false, directory: '/app/tests', setup: '/app/log-in.ts' }), `import { expect, test } from '@playwright/test';
import setup from '../log-in';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', locale: 'nl' });

test.beforeEach(async ({ page, context, baseURL }) => {
  await setup({ page, context, origin: baseURL ?? '', options: { phone: true, dark: true, locale: 'nl' } });
});

test('A title', async ({ page }) => {
  await page.goto('/account');
  done();
});
`);
});

const executablePath = process.env['CHROMIUM_PATH'];
const run = (code: string, baseURL: string): ReturnType<typeof runTest> => runTest(code, { baseURL, setup: null, times: 1, browser: executablePath ? { executablePath } : {} });

await test('the file is a test that Playwright runs', async () => {
  const [criterion] = parseCriteria('## Criteria\n\n1. A title\n   Given /\n   - Then see "Hello"\n').criteria;
  assert.ok(criterion);
  const code = testFile({ criterion, lines: ["await page.getByRole('button', { name: 'Copy' }).click();", "await expect(page.getByText('Copied')).toBeVisible();"], answersOk: false, directory: '/app/tests', setup: null });
  await withApp(true, async (origin) => assert.equal((await run(code, origin)).passed, true));
  await withApp(false, async (origin) => assert.match((await run(code, origin)).output, /getByText\('Copied'\)/));
});

await test('a test for "not see" fails while a frame still shows the text, also when the frame went away while the test was made', async () => {
  const [criterion] = parseCriteria('## Criteria\n\n1. A title\n   Given /framed\n   - click "Dismiss"\n   - not see "Old banner"\n').criteria;
  assert.ok(criterion);
  const lines: string[] = [];
  await withApp(true, (origin) => withBrowser(async (browser) => {
    const page = await browser.newPage();
    watchFrames(page);
    await page.goto(`${origin}/framed`);
    for (const step of criterion.steps) lines.push(...await translate(page, step, { origin, typing: 'fill' }));
  }));
  const code = testFile({ criterion, lines, answersOk: false, directory: '/app/tests', setup: null });
  await withApp(true, async (origin) => assert.equal((await run(code, origin)).passed, true));
  await withApp(false, async (origin) => assert.match((await run(code, origin)).output, /getByText\('Old banner'\)/));
});

const COLUMNS = `<div style="display:flex">${['Open', 'Paid'].map((name) => `<div class="column" style="width:200px;height:300px"><h2>${name}</h2>${name === 'Open' ? '<div id="card" draggable="true" style="padding:30px"><a href="#">Anna</a></div>' : ''}</div>`).join('')}</div>`;
const DROPS = `<script>for (const column of document.querySelectorAll('.column')) { column.ondragover = (event) => event.preventDefault(); column.ondrop = () => column.append(document.querySelector('#card')); }</script>`;
const LIFTS_ON_THE_FIRST_MOVE = `<script>
  const card = document.querySelector('#card');
  let moves = null;
  let over = null;
  card.ondragstart = (event) => event.preventDefault();
  card.onpointerdown = () => { moves = 0; };
  addEventListener('pointermove', ({ clientX, clientY }) => { if (moves !== null && ++moves > 1) over = document.elementFromPoint(clientX, clientY)?.closest('.column'); });
  addEventListener('pointerup', () => { over?.append(card); moves = null; });
</script>`;

await test('the line for a drag takes the same card to the same place', async () => {
  await withBrowser(async (browser) => {
    const page = await browser.newPage();
    await page.setContent(COLUMNS + DROPS);
    const step = parseStep('drag "Anna" to "Paid"');
    assert.ok(!('error' in step));
    const [line = ''] = await translate(page, step, { origin: 'http://localhost', typing: 'fill' });
    assert.match(line, /^await page\.getByRole\('link', { name: 'Anna' }\)\.dragTo\(page\.getByRole\('heading', { name: 'Paid' }\), { sourcePosition: { x: -?\d+, y: -?\d+ }, targetPosition: { x: \d+, y: \d+ }, steps: 10, force: true }\);$/);
    await Promise.all([DROPS, LIFTS_ON_THE_FIRST_MOVE].map(async (script) => {
      const code = `import { expect, test } from '@playwright/test';\n\ntest('x', async ({ page }) => {\n  await page.setContent(${JSON.stringify(COLUMNS + script)});\n  ${line}\n  await expect(page.locator('.column').nth(1)).toContainText('Anna');\n});\n`;
      const { passed, output } = await run(code, 'http://localhost');
      assert.ok(passed, output);
    }));
  });
});
