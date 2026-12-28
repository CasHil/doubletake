import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { answersIn, type Filmed } from './answer.ts';
import type { Moment } from './line-up.ts';

const HAND = { x: 0, y: 0, width: 72, height: 72 };
const WAVE = 'drawbox=20:20:80:80:blue:fill';
const RESULTS = 'drawbox=400:300:400:200:black:fill';
const STATUS = 'drawbox=400:100:120:40:black:fill';
const click: Moment = { start: 0, aim: 0.5, arrival: 0.9, cue: 1, answer: null, end: 3, stopped: false, looks: false };

function film(t: TestContext, ...pictures: [number, string][]): Filmed {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-answer-'));
  t.after(() => { fs.rmSync(folder, { recursive: true, force: true }); });
  const shots = pictures.map(([at, drawn], i) => {
    const file = path.join(folder, `shot-${i}.jpg`);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=white:s=1280x800,${drawn}`, '-frames:v', '1', '-update', '1', file]);
    return { file, at };
  });
  return { folder, shots, window: { width: 640, height: 400 } };
}

await test('the click is where its wave shows, and the answer is where the page changes most', async (t) => {
  const filmed = film(t, [0, 'null'], [1.1, WAVE], [1.4, `${WAVE},${STATUS}`], [1.8, RESULTS], [2.6, `${RESULTS},${STATUS}`]);
  const [seen] = await answersIn(filmed, [{ moment: click, own: HAND }]);
  assert.deepEqual([seen?.cue, seen?.answer], [1.1, 1.8]);
});

await test('a click that changes nothing but the pointer has no answer', async (t) => {
  const filmed = film(t, [0, 'null'], [1.1, WAVE], [1.6, 'null']);
  const [seen, looking, stopped] = await answersIn(filmed, [{ moment: click, own: HAND }, { moment: { ...click, looks: true }, own: null }, { moment: { ...click, stopped: true }, own: null }]);
  assert.deepEqual([seen?.answer, looking?.cue, looking?.answer, stopped?.cue], [null, 1.1, null, 1]);
});
