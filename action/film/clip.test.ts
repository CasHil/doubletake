import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isEmpty, makeClip, startOf } from './clip.ts';
import type { Shot } from './screencast.ts';
import { watchClips } from '../fixture/clip.ts';

const WINDOW = { width: 1280, height: 800 };
const GREEN = [22, 101, 52];
const page = (colour: string): string => `color=${colour}:s=2560x1600,drawbox=0:0:2560:20:black:fill`;

function studio(): { folder: string; draw: (name: string, source: string, at: number) => Shot } {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-clip-'));
  process.on('exit', () => { fs.rmSync(folder, { recursive: true, force: true }); });
  const draw = (name: string, source: string, at: number): Shot => {
    const file = path.join(folder, name);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', source, '-frames:v', '1', '-update', '1', file]);
    return { file, at };
  };
  return { folder, draw };
}

await test('a clip starts at the first caption, closes in, and stays on the last caption', async () => {
  const { folder, draw } = studio();
  const shots = [draw('loading.jpg', page('red'), -2), draw('page.jpg', page('white'), -0.1), draw('later.jpg', page('0xeeeeee'), 1)];
  const captions = {
    width: 380,
    gap: 0,
    scale: 1040 / 380,
    scripts: [{ steps: 1, lines: [{ text: 'See "Total"', tone: 'step' as const, at: 0 }] }],
    shots: [draw('step.png', 'color=0x0d1117:s=1040x322', 0), draw('holds.png', 'color=0x166534:s=1040x322', 2)],
    full: draw('full.png', 'color=0x0d1117:s=1040x322', 0).file,
  };
  const file = path.join(folder, 'clip.webp');
  await makeClip({ shots, captions, view: { x: 40, y: 300, width: 520, height: 400 }, whole: WINDOW, verdictAt: 2 }, file);
  const [clip] = await watchClips([file]);
  assert.ok(clip);
  assert.deepEqual([clip.width, clip.height, Math.round(clip.seconds * 10)], [1040, 800 + 322, 67]);
  assert.ok((clip.first.rows[0] ?? 255) < 60, 'the clip starts with the top of the window');
  assert.ok((clip.first.rows[400] ?? 0) > 245, 'the clip starts with the page as it is then');
  assert.ok((clip.last.rows[0] ?? 0) > 225, 'the clip closed in on a place without the top');
  assert.ok(clip.last.corner.every((value, i) => Math.abs(value - (GREEN[i] ?? 0)) < 12), `the caption is rgb(${clip.last.corner.join(', ')})`);
});

await test('a clip opens on as much of the window as fits its shape, with the place inside', () => {
  assert.deepEqual(startOf({ x: 700, y: 380, width: 520, height: 400 }, WINDOW), { x: 240, y: 0, width: 1040, height: 800 });
  const nearlyAll = { x: 0, y: 0, width: 1200, height: 750 };
  assert.equal(startOf(nearlyAll, WINDOW), nearlyAll);
});

await test('a place counts as empty by what the last picture shows there', async () => {
  const last = studio().draw('last.jpg', 'color=0xf4f4f5:s=2560x1600,drawbox=40:40:160:40:black:fill', 1);
  assert.equal(await isEmpty(last, { x: 0, y: 0, width: 200, height: 100 }), false);
  assert.equal(await isEmpty(last, { x: 300, y: 200, width: 300, height: 200 }), true);
});
