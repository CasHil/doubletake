import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { endsEmpty, makeClip } from './clip.ts';

const PALE_PAGE = 'gradients=s=720x450:c0=0xf4fbf6:c1=0xfdf9f6:x0=0:y0=0:x1=720:y1=450:speed=0.02:r=12:d=4';
const GREEN = [22, 101, 52];

const lastPixel = (clip: string): number[] => [...execFileSync('ffmpeg', ['-loglevel', 'error', '-sseof', '-0.2', '-i', clip, '-vf', 'crop=1:1:4:ih-4', '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])];

function endsOnGreen(clip: string): void {
  const pixel = lastPixel(clip);
  assert.ok(pixel.length === 3 && pixel.every((value, i) => Math.abs(value - (GREEN[i] ?? 0)) < 12), `the caption is rgb(${pixel.join(', ')})`);
}

await test('the last caption keeps its colour on a pale page, and shows when the film stops too early', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-clip-'));
  t.after(() => { fs.rmSync(folder, { recursive: true, force: true }); });
  const make = (source: string, name: string, ...options: string[]): string => {
    const file = path.join(folder, name);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', source, ...options, file]);
    return file;
  };
  const video = make(PALE_PAGE, 'page.webm');
  const step = make('color=0x111827:s=720x54', 'step.png', '-frames:v', '1');
  const holds = make('color=0x166534:s=720x54', 'holds.png', '-frames:v', '1');
  for (const verdictAt of [3, 6]) {
    const clip = path.join(folder, `verdict-at-${verdictAt}.gif`);
    const captions = [{ picture: step, from: 0, to: verdictAt }, { picture: holds, from: verdictAt, to: 99 }];
    await makeClip({ video, start: 0, view: { x: 0, y: 0, width: 720, height: 450 }, bar: { height: 54, captions } }, clip);
    endsOnGreen(clip);
  }
});

await test('a place counts as empty by the last picture of the film, also with the noise of a video', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-empty-'));
  t.after(() => { fs.rmSync(folder, { recursive: true, force: true }); });
  const video = path.join(folder, 'page.webm');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=0xf4f4f5:s=640x400:d=3', '-vf', "drawbox=20:20:80:20:black:fill,drawbox=400:300:80:20:black:fill:enable='lt(t,1)'", video]);
  assert.equal(await endsEmpty(video, { x: 0, y: 0, width: 200, height: 100 }), false);
  assert.equal(await endsEmpty(video, { x: 300, y: 200, width: 300, height: 200 }), true);
});
