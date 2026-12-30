import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { withApp } from '../action/fixture/app.ts';
import { keep } from './keep.ts';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-keep-test-'));
process.on('exit', () => { fs.rmSync(temporary, { recursive: true, force: true }); });

let folders = 0;
const newFolder = (): string => fs.mkdtempSync(path.join(temporary, `${folders++}-`));

type Extra = Partial<Parameters<typeof keep>[0]>;

const keepOnBoth = async (body: string, extra: Extra = {}): Promise<{ file: string; notes: string[]; code: string }> => {
  const kept: { file: string; notes: string[] }[] = [];
  await withApp(false, (baseUrl) => withApp(true, async (url) => {
    kept.push(await keep({ body: `## Criteria\n\n${body}`, n: 1, url, baseUrl, setup: null, directory: newFolder(), ...extra }));
  }));
  const [{ file, notes } = assert.fail('Nothing was kept.')] = kept;
  return { file, notes, code: fs.readFileSync(file, 'utf8') };
};

const COPY = '1. **The copy button confirms the copy**\n   Given /\n   - When click "Copy"\n   - Then see "Copied"\n';

await test('a criterion becomes a test that passes on the new version and fails on the old one', async () => {
  const { file, notes, code } = await keepOnBoth(COPY);
  assert.equal(path.basename(file), 'the-copy-button-confirms-the-copy.spec.ts');
  assert.equal(code, `import { expect, test } from '@playwright/test';

test('The copy button confirms the copy', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByText('Copied')).toBeVisible();
});
`);
  assert.match(notes[0] ?? '', /^Passes on .* 3 times in a row/);
  assert.match(notes[1] ?? '', /^Fails on the old version\. It waited for getByText\('Copied'\)/);
});

await test('a "not see" that fails once the answer is in becomes no test', () =>
  assert.rejects(keepOnBoth('1. A\n   Given /waiting?/slowly\n   - not see "Slow news"\n'), /Expected not to see "Slow news", but it is on the page/));

await test('every other step and page option has its own line', async () => {
  const { code } = await keepOnBoth(`1. It's all there
   Given / (phone, dark, nl)
   - When type "shoes" into "Search"
   - And press "Enter"
   - And hover "Copy"
   - And wait 10ms
   - Then see "Results for shoes"
   - And not see "Missing"
   - And see picture "hero-new"
   - And scroll to "Get in touch"
   - When go to "/pricing"
   - Then see "Prices"
`);
  assert.equal(code, `import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', locale: 'nl' });

test('It\\'s all there', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Search').fill('shoes');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Copy' }).hover();
  await page.waitForTimeout(10);
  await expect(page.getByText('Results for shoes')).toBeVisible();
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => undefined);
  await page.waitForTimeout(1000);
  await expect(page.getByText('Missing')).toBeHidden();
  await expect(page.locator('img[src*="hero-new"]')).toBeVisible();
  await page.getByText('Get in touch').scrollIntoViewIfNeeded();
  await page.goto('/pricing');
  await expect(page.getByText('Prices')).toBeVisible();
});
`);
});

await test('a field that listens to keys gets key presses', async () => {
  const { code } = await keepOnBoth('1. A title\n   Given /keys\n   - When type "tea" into "Find"\n   - Then see "Results for tea"\n', { baseUrl: null });
  assert.match(code, /getByLabel\('Find'\)\.click\(\);\n  await page\.keyboard\.press\('ControlOrMeta\+a'\);\n  await page\.keyboard\.type\('tea'\);/);
});

await test('a test says OK to a question of the browser, as the criterion did', async () => {
  const { code } = await keepOnBoth('1. A title\n   Given /ask\n   - When click "Cancel"\n   - Then see "It is cancelled"\n', { baseUrl: null });
  assert.match(code, /page\.on\('dialog', \(dialog\) => dialog\.accept\(dialog\.defaultValue\(\)\)\);\n  await page\.goto/);
  await keepOnBoth('1. A title\n   Given /draft\n   - Then see "It is restored"\n', { baseUrl: null });
});

await test('a setup script runs before the test, from where it is', async () => {
  const directory = newFolder();
  const setup = path.join(directory, 'log-in.ts');
  fs.writeFileSync(setup, `export default async ({ page, origin }) => {
  await page.goto(origin);
  await page.context().addCookies([{ name: 'session', value: '1', url: origin }]);
};\n`);
  const { code, notes } = await keepOnBoth('1. The account opens\n   Given /account (kept, dark)\n   - Then see "Your account"\n', { setup, directory: path.join(directory, 'tests') });
  assert.match(code, /^import setup from '\.\.\/log-in';$/m);
  assert.match(code, /await setup\(\{ page, context, origin: baseURL \?\? '', options: \{ dark: true \} \}\);/);
  assert.match(notes[1] ?? '', /Not tried on the old version, because `kept`/);
});

await test('a page that leaves the app without the session of the setup is kept with the setup, and not without it', () =>
  withApp(true, async (other) => {
    const directory = newFolder();
    const setup = path.join(directory, 'log-in.ts');
    fs.writeFileSync(setup, `export default async ({ page, origin }) => {
  await page.goto(origin);
  await page.context().addCookies([{ name: 'session', value: '1', url: origin }]);
};\n`);
    const body = `1. The account opens\n   Given /company?to=${other}/\n   - go to "/pricing"\n   - Then see "Prices"\n`;
    await keepOnBoth(body, { setup, directory: path.join(directory, 'with') });
    assert.equal(fs.readdirSync(path.join(directory, 'with')).length, 1);
    await assert.rejects(keepOnBoth(body, { directory: path.join(directory, 'without') }), /isn't the app/);
    assert.equal(fs.existsSync(path.join(directory, 'without')), false);
  }));

await test('nothing is written when the test would prove nothing, or a file is in the way', async () => {
  const directory = newFolder();
  await assert.rejects(keepOnBoth('1. A title\n   Given /\n   - Then see "Share this page"\n', { directory }), /also passes on the old version/);
  await assert.rejects(keepOnBoth('1. A title\n   Given /\n   - Then see "Sold out"\n', { directory }), /Expected to see "Sold out"/);
  await assert.rejects(keepOnBoth(COPY, { directory, n: 2 }), /no criterion 2.*\n1\. The copy button/);
  assert.deepEqual(fs.readdirSync(directory), []);
  fs.writeFileSync(path.join(directory, 'the-copy-button-confirms-the-copy.spec.ts'), 'mine');
  await assert.rejects(keepOnBoth(COPY, { directory }), /already exists/);
});

await test('without an old version it says that the test was not tried there', async () => {
  const { notes } = await keepOnBoth(COPY, { baseUrl: null });
  assert.match(notes[1] ?? '', /^Not tried on the old version/);
});

const BOARD_THAT_MISSES_A_QUICK_DRAG = `<!doctype html><div style="display:flex">
  <div class="column" style="width:200px;height:300px"><h2>Open</h2><p id="card">Anna</p></div>
  <div class="column" style="width:200px;height:300px"><h2>Paid</h2></div></div>
<script>
  let held = null;
  card.onpointerdown = (event) => { event.preventDefault(); held = { since: performance.now(), moves: 0 }; };
  addEventListener('pointermove', () => { if (held) held.moves++; });
  addEventListener('pointerup', ({ clientX, clientY }) => {
    if (held && (held.moves < 4 || performance.now() - held.since > 400)) document.elementFromPoint(clientX, clientY).closest('.column')?.append(card);
    held = null;
  });
</script>`;

await test('a drag in one go becomes the test when a drag in steps does not work', async () => {
  const server = createServer((_request, response) => { response.setHeader('content-type', 'text/html').end(BOARD_THAT_MISSES_A_QUICK_DRAG); }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address !== null && typeof address === 'object');
  try {
    const { code } = await keepOnBoth('1. A\n   Given /\n   - drag "Anna" to "Paid"\n   - see "Anna" in "Paid"\n', { url: `http://127.0.0.1:${address.port}`, baseUrl: null });
    assert.match(code, /\.dragTo\(/);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
