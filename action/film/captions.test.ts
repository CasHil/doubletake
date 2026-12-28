import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { withBrowser } from '../browser/launch.ts';
import { drawCaptions, startCaptions } from './captions.ts';

await test('a long failure can be read to its last word on a phone', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-captions-'));
  await withBrowser(async (browser) => {
    const drawn = async (text: string): Promise<Buffer> => {
      const captions = startCaptions(1);
      captions.say(text, 'fails');
      const [shot] = await drawCaptions(browser, captions, { width: 390, scale: 1 }, folder);
      return fs.readFile(shot?.file ?? '');
    };
    const message = 'Expected "Express" in "Delivery", but it only has "Standard", "Next day", "Pick up in a store", ';
    assert.notDeepEqual(await drawn(`${message}"Evening".`), await drawn(`${message}"Morning".`));
  });
  await fs.rm(folder, { recursive: true });
});
