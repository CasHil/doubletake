import assert from 'node:assert/strict';
import { test } from 'node:test';
import { takePicture } from './screenshot.ts';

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
