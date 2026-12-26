import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { removeFolder } from './remove.ts';

const STILL_WRITING = 400;

async function writeFor(ms: number, folder: string): Promise<void> {
  const until = performance.now() + ms;
  for (let i = 0; performance.now() < until; i++) await fs.writeFile(path.join(folder, String(i)), '').catch(() => undefined);
}

await test('a folder that something still writes to is removed once that ends', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-busy-'));
  const inside = path.join(folder, 'reel');
  await fs.mkdir(inside);
  const writing = writeFor(STILL_WRITING, inside);
  await pause(STILL_WRITING / 10);
  await removeFolder(folder);
  await writing;
  await assert.rejects(fs.stat(folder), /ENOENT/);
});
