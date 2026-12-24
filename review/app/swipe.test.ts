import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium, type CDPSession, type Page } from 'playwright';
import { startDemo } from '../demo/main.ts';

const PORT = 4619;
const HOLD = 200;
const SETTLE = 1000;
const executablePath = process.env['CHROMIUM_PATH'];

function onScreen(): string {
  const feed = document.querySelector('#feed');
  const top = feed?.getBoundingClientRect().top ?? 0;
  const steps = feed?.querySelectorAll('.context, .clips, .page') ?? [];
  const at = [...steps].find((step) => Math.abs(step.getBoundingClientRect().top - top) < 10);
  return at?.querySelector('h1, h3')?.textContent ?? '';
}

async function swipeUp(page: Page, touch: CDPSession): Promise<void> {
  const move = async (type: 'touchStart' | 'touchMove', y: number): Promise<void> => {
    await touch.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: 100, y }] });
  };
  await move('touchStart', 600);
  for (let y = 580; y >= 220; y -= 20) await move('touchMove', y);
  await page.waitForTimeout(HOLD);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

await test('on a phone, every swipe up shows the next proof, with before and after on one screen', async (t) => {
  const server = await startDemo(PORT);
  t.after(() => server.close());
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  t.after(() => browser.close());
  for (const width of [360, 430]) {
    const page = await browser.newPage({ viewport: { width, height: 700 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.locator('.card').nth(3).waitFor();
    const touch = await page.context().newCDPSession(page);
    const seen = [await page.evaluate(onScreen)];
    for (let i = 0; i < 6; i += 1) {
      await swipeUp(page, touch);
      await page.waitForTimeout(SETTLE);
      seen.push(await page.evaluate(onScreen));
    }
    assert.deepEqual(seen, [
      'Confirm when a product link is copied #128', 'Proof 1 of 2Copying a link confirms the copy', 'Proof 2 of 2The confirmation fits on a phone',
      'Filter chairs by colour #131', 'Proof 1 of 2Choosing Green leaves only green chairs', 'Proof 2 of 2Page /',
      'Give people 30 days to return a chair #135',
    ], `${width} pixels wide`);
    const tooTall = await page.evaluate(() => [...document.querySelectorAll('.clips')].filter((proof) => proof.scrollHeight > (proof.closest('.sheet')?.clientHeight ?? 0)).length);
    assert.equal(tooTall, 0);
    await page.close();
  }
});
