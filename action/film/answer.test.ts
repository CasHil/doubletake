import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { answersIn, type Filmed, type Played } from './answer.ts';
import type { Moment } from './line-up.ts';

const HAND = { x: 0, y: 0, width: 72, height: 72 };
const ARROW = { x: 32, y: 32, width: 32, height: 36 };
const WAVE = 'drawbox=20:20:80:80:blue:fill';
const RESULTS = 'drawbox=400:300:400:200:black:fill';
const STATUS = 'drawbox=400:100:120:40:black:fill';
const CARET = 'drawbox=400:100:4:40:black:fill';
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

const played = (moment: Partial<Moment> = {}, found = 3): Played => ({ moment: { ...click, ...moment }, covered: moment.looks ? null : ARROW, own: moment.looks ? null : HAND, found, isSeen: !moment.stopped });

await test('the click is where its wave shows, and the answer is where the page changes most', async (t) => {
  const filmed = film(t, [0, 'null'], [1.05, CARET], [1.1, WAVE], [1.4, `${WAVE},${STATUS}`], [1.8, RESULTS], [2.6, `${RESULTS},${STATUS}`]);
  const [seen] = await answersIn(filmed, [played()]);
  assert.deepEqual([seen?.cue, seen?.answer, seen?.end], [1.1, 1.8, 3]);
});

await test('a click that changes nothing but the pointer has no answer', async (t) => {
  const filmed = film(t, [0, 'null'], [1.1, WAVE], [1.6, 'null']);
  const [seen, looking, stopped] = await answersIn(filmed, [played(), played({ looks: true }), played({ stopped: true })]);
  assert.deepEqual([seen?.answer, looking?.cue, looking?.answer, stopped?.cue], [null, 1.1, null, 1]);
});

await test('a click that changes only its own button has an answer, also while its wave still shows', async (t) => {
  const button = 'drawbox=30:30:60:40:green:fill';
  const early = film(t, [0, 'null'], [1.1, WAVE], [1.3, `drawbox=20:20:20:80:blue:fill,${button}`], [1.7, button]);
  const late = film(t, [0, 'null'], [1.1, WAVE], [1.6, 'null'], [3.4, button], [4.2, RESULTS]);
  const [[quick], [slow]] = await Promise.all([answersIn(early, [played()]), answersIn(late, [played(), played({ start: 3, aim: 4.1, cue: 4.1, end: 5, looks: true }, 3.6)])]);
  assert.deepEqual([quick?.answer, slow?.answer], [1.3, 3.4]);
});

await test('a wave that still shows when the step ends is not a change of the button', async (t) => {
  const filmed = film(t, [0, 'null'], [1.1, WAVE], [1.2, 'drawbox=16:16:88:88:blue:fill'], [1.5, 'null'], [2.9, 'drawbox=30:30:60:40:green:fill']);
  const [seen] = await answersIn(filmed, [played({ end: 1.3 }, 1.3), played({ start: 1.3, aim: 1.7, cue: 1.7, end: 2, looks: true }, 1.4)]);
  assert.equal(seen?.answer, null);
});

await test('a pointer that fades after the click is not a change of the button', async (t) => {
  const arrow = 'drawbox=70:70:40:50:black:fill';
  const [seen] = await answersIn(film(t, [0, arrow], [1.1, `${arrow},drawbox=20:20:40:40:blue:fill`], [1.5, arrow], [1.8, 'null']), [played()]);
  assert.equal(seen?.answer, null);
});

await test('a key without a pointer on the page has an answer too', async (t) => {
  const [seen] = await answersIn(film(t, [0, 'null'], [1.6, RESULTS]), [{ ...played(), own: null, covered: null }]);
  assert.equal(seen?.answer, 1.6);
});

await test('an answer that comes while the next step looks for it still belongs to the click', async (t) => {
  const filmed = film(t, [0, 'null'], [1.1, WAVE], [1.4, STATUS], [3.8, RESULTS], [4.4, 'null']);
  const next = { start: 3, aim: 4.5, arrival: 4.5, cue: 4.5, end: 5, looks: true };
  const [seen, looking] = await answersIn(filmed, [played(), played(next, 4)]);
  assert.deepEqual([seen?.answer, seen?.end, looking?.start], [3.8, 3.9, 3.9]);
});

await test('a loading picture is not the answer when the next step sees something later', async (t) => {
  const filmed = film(t, [0, 'null'], [1.1, WAVE], [1.4, RESULTS], [3.2, STATUS], [3.8, `${STATUS},drawbox=400:500:200:40:black:fill`]);
  const next = { start: 3, aim: 4.5, arrival: 4.5, cue: 4.5, end: 5, looks: true };
  const [seen] = await answersIn(filmed, [played(), played(next, 3.5)]);
  const [missed] = await answersIn(filmed, [played(), played({ ...next, stopped: true }, 5)]);
  assert.deepEqual([seen?.answer, missed?.answer], [3.2, 3.2]);
});
