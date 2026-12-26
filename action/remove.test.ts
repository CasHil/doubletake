import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { removeFolder } from './remove.ts';

async function writeFor(ms: number, folder: string): Promise<void> {
  const until = performance.now() + ms;
  for (let i = 0; performance.now() < until; i++) await fs.writeFile(path.join(folder, String(i)), '').catch(() => undefined);
}

async function busyFolder(ms: number): Promise<{ folder: string; writing: Promise<void> }> {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-busy-'));
  const inside = path.join(folder, 'reel');
  await fs.mkdir(inside);
  const writing = writeFor(ms, inside);
  await pause(40);
  return { folder, writing };
}

await test('a folder that something still writes to is removed once that ends', async () => {
  const { folder, writing } = await busyFolder(400);
  await removeFolder(folder);
  await writing;
  await assert.rejects(fs.stat(folder), /ENOENT/);
});

await test('a folder that never comes free is left behind in time', async () => {
  const { folder, writing } = await busyFolder(4000);
  const start = performance.now();
  await removeFolder(folder, 500);
  const took = performance.now() - start;
  assert.ok(took < 2000, `took ${took} ms`);
  await writing;
  await fs.rm(folder, { recursive: true, force: true });
});
