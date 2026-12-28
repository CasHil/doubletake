import test from 'node:test';
import assert from 'node:assert/strict';
import { withBrowser } from '../browser/launch.ts';
import type { Spot } from './close-up.ts';
import { showCursor } from './overlay.ts';
import { runStep } from '../steps/steps.ts';

function driftUntilTheRing(): void {
  const text = document.querySelector('p');
  const drift = (): void => {
    if (window.doubletakeOverlay?.root.querySelector('.ring')) return;
    if (text) text.style.top = `${performance.now() % 400}px`;
    setTimeout(drift);
  };
  drift();
}

function middles(): number[] {
  const text = document.createRange();
  text.selectNodeContents(document.querySelector('p') ?? document.body);
  return [text, window.doubletakeOverlay?.root.querySelector('.ring')].map((found) => {
    const { y, height } = found?.getBoundingClientRect() ?? { y: NaN, height: 0 };
    return y + height / 2;
  });
}

await test('the ring and the close-up are where the text is, also when the page was still moving', async () => {
  await withBrowser(async (browser) => {
    const page = await browser.newPage();
    await page.setContent('<p style="position:absolute;margin:0">Privacy</p>');
    await showCursor(page);
    await page.evaluate(driftUntilTheRing);
    const spots: Spot[] = [];
    await runStep(page, { verb: 'see', args: ['Privacy'], source: 'see "Privacy"' }, 'about:blank', (spot) => spots.push(spot));
    await page.waitForTimeout(100);
    const [text = NaN, ring = NaN] = await page.evaluate(middles);
    const found = [ring, ...spots.map(({ y, height }) => y + height / 2)];
    assert.equal(found.length, 2);
    for (const middle of found) assert.ok(Math.abs(middle - text) <= 2, `${middle} is not at ${text}`);
  });
});
