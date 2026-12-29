import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { withBrowser } from '../browser/launch.ts';
import { drawCaptions, saidIn, startCaptions } from './captions.ts';
import type { Shot } from './screencast.ts';

const shadesOf = (shot: Shot | undefined): Buffer => execFileSync('ffmpeg', ['-loglevel', 'error', '-i', shot?.file ?? '', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1']);

await test('a long failure can be read to its last word on a phone', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-captions-'));
  await withBrowser(async (browser) => {
    const drawn = async (text: string): Promise<Buffer> => {
      const captions = startCaptions(1);
      captions.say('Choose "Express" in "Delivery"', 'step');
      captions.say('Choose "Express" in "Delivery"', 'fails', text);
      const shots = await drawCaptions(browser, captions, { width: 390, scale: 1 }, folder);
      return fs.readFile(shots.at(-1)?.file ?? '');
    };
    const message = 'Expected "Express" in "Delivery", but it only has "Standard", "Next day", "Pick up in a store", ';
    assert.notDeepEqual(await drawn(`${message}"Evening".`), await drawn(`${message}"Morning".`));
  });
  await fs.rm(folder, { recursive: true });
});

await test('a bar counts the steps, and says at which one it failed, what that step was and why', () => {
  const captions = startCaptions(3);
  captions.say('Answers OK to "Reload?"', 'aside');
  captions.say('Open the menu', 'step');
  captions.say('Click "Save"', 'step');
  captions.say('Click "Save"', 'fails', 'Nothing on the page says "Save".');
  const said = captions.lines.map((line) => saidIn(captions, line));
  assert.deepEqual(said.map(({ count }) => count), ['Before the first step', 'Step 1 of 3', 'Step 2 of 3', 'Failed at step 2 of 3']);
  assert.deepEqual(said.at(-1), { count: 'Failed at step 2 of 3', what: 'Click <b>“Save”</b>', why: 'Nothing on the page says <b>“Save”</b>.' });
});

await test('the step stays in its place while its side fails', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-captions-'));
  const captions = startCaptions(3);
  captions.say('Click "Save"', 'step');
  captions.say('Click "Save"', 'fails', 'Nothing on the page says "Save".');
  const [step = Buffer.alloc(0), ...failing] = (await withBrowser((browser) => drawCaptions(browser, captions, { width: 440, scale: 1 }, folder))).map(shadesOf);
  const white = [...step.keys()].filter((i) => i > 440 * 26 && i < 440 * 46 && (step[i] ?? 0) > 250);
  assert.ok(white.length > 20 && failing.length > 5);
  for (const shades of failing) assert.ok(white.every((i) => (shades[i] ?? 0) > 235));
  await fs.rm(folder, { recursive: true });
});
