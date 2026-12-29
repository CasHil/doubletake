import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { withBrowser } from '../browser/launch.ts';
import { drawCaptions, startCaptions } from './captions.ts';
import type { Shot } from './screencast.ts';

const shadesOf = (shot: Shot | undefined): Buffer => execFileSync('ffmpeg', ['-loglevel', 'error', '-i', shot?.file ?? '', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1']);

await test('the line for how far a side is stays whole while that side fails', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-captions-'));
  const captions = startCaptions(3);
  captions.say('Click "Save"', 'step');
  captions.say('Nothing on the page says "Save"', 'fails');
  const [step = Buffer.alloc(0), ...failing] = (await withBrowser((browser) => drawCaptions(browser, captions, { width: 380, scale: 1 }, folder))).map(shadesOf);
  const white = [...step.keys()].filter((i) => i > 380 * 96 && (step[i] ?? 0) > 250);
  assert.ok(white.length > 300 && failing.length > 5);
  for (const shades of failing) assert.ok(white.every((i) => (shades[i] ?? 0) > 235));
  await fs.rm(folder, { recursive: true });
});

await test('a long failure can be read to its last word on a phone', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-captions-'));
  await withBrowser(async (browser) => {
    const drawn = async (text: string): Promise<Buffer> => {
      const captions = startCaptions(1);
      captions.say(text, 'fails');
      const [shot] = await drawCaptions(browser, captions, { width: 380, scale: 1 }, folder);
      return fs.readFile(shot?.file ?? '');
    };
    const message = 'Expected "Express" in "Delivery", but it only has "Standard", "Next day", "Pick up in a store", ';
    assert.notDeepEqual(await drawn(`${message}"Evening".`), await drawn(`${message}"Morning".`));
  });
  await fs.rm(folder, { recursive: true });
});
