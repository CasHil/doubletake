import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startDemo } from '../demo/main.ts';

const PORT = 4621;
const executablePath = process.env['CHROMIUM_PATH'];

await test('a page with close-ups keeps the text that changed one tap away', async (t) => {
  const server = await startDemo(PORT);
  t.after(() => server.close());
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/`);
  const proof = page.locator('.page').first();
  await proof.waitFor();
  assert.equal(await proof.getByText('All colours').count(), 0);
  await proof.getByRole('button', { name: 'Show the text that changed' }).click();
  assert.equal(await proof.getByText('All colours').count(), 1);
});
