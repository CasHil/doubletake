import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withBrowser } from './launch.ts';
import { readPicture, rowAt } from '../compare/pixels.ts';
import { takePicture, takeWholePage } from './screenshot.ts';
import { takeSharp } from './sharp.ts';

const REFUSED = 'page.screenshot: Protocol error (Page.captureScreenshot): Unable to capture screenshot';

function camera(...answers: string[]): { taken: () => number; screenshot: () => Promise<Buffer> } {
  let taken = 0;
  return {
    taken: () => taken,
    screenshot: async () => {
      const answer = answers[taken++];
      if (answer === undefined) return Buffer.from('picture');
      throw new Error(answer);
    },
  };
}

await test('asks again for a picture that the browser refused, and waits longer each time', async () => {
  const page = camera(REFUSED, REFUSED, REFUSED, REFUSED);
  const start = performance.now();
  assert.equal(String(await takePicture(page, {})), 'picture');
  assert.equal(page.taken(), 5);
  assert.ok(performance.now() - start >= 2900);
});

await test('gives up after five refusals', async () => {
  const page = camera(REFUSED, REFUSED, REFUSED, REFUSED, REFUSED);
  await assert.rejects(takePicture(page, {}), /Unable to capture/);
  assert.equal(page.taken(), 5);
});

await test('does not ask again after any other error', async () => {
  const page = camera('Target page, context or browser has been closed');
  await assert.rejects(takePicture(page, {}), /has been closed/);
  assert.equal(page.taken(), 1);
});

await test('a very tall page has its last part in the picture, and what is fixed to the window only once', () =>
  withBrowser(async (browser) => {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    const bar = '<header style="position:fixed;top:0;width:100%;height:20px;background:#00f"></header>';
    await page.setContent(`<body style="margin:0"><main style="backdrop-filter:blur(8px)"><p style="height:19000px;margin:0">Top</p><p style="height:100px;margin:0;background:#f00">End</p></main>${bar}`);
    const picture = await readPicture(await takeWholePage(page));
    const colourAt = (y: number): number[] => [...rowAt(picture, y).subarray(-3)];
    assert.deepEqual([picture.height, colourAt(10), colourAt(8010), colourAt(16_010), colourAt(19_050)], [19_100, [0, 0, 255], [255, 255, 255], [255, 255, 255], [255, 0, 0]]);
  }));

await test('the sharp picture of a page that is wider than the window goes on to its right edge', () => withBrowser(async (browser) => {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  await page.setContent('<body style="margin:0"><div style="width:1500px;height:200px;background:linear-gradient(90deg,#fff 1400px,#f00 1400px)"></div>');
  const [slice] = await takeSharp(page, 1);
  assert.ok(slice);
  const picture = await readPicture(slice.png);
  assert.equal(picture.width, 1500);
  assert.deepEqual([...rowAt(picture, 0).subarray(-3)], [255, 0, 0]);
}));
