import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import type { Drawn } from './captions.ts';
import { fillLine, LINE, partsOf } from './progress.ts';
import { FPS } from './screencast.ts';

const step = (at: number) => ({ text: 'See "Total"', tone: 'step' as const, at });
const fails = (at: number) => ({ text: 'Nothing on the page says "Total"', tone: 'fails' as const, at });
const PLAYING = { opening: 1, seconds: 10 };
const PART = 100;
const WIDTH = 2 * LINE.margin + 3 * PART + 2 * LINE.gap;
const TALL = 30;

await test('each part of the line lasts as long as its step, and the last one until the side fails or the clip ends', () => {
  assert.deepEqual(partsOf({ lines: [step(0), step(3)] }, PLAYING), [{ from: 0, to: 4 }, { from: 4, to: 10 }]);
  assert.deepEqual(partsOf({ lines: [step(0), step(3), fails(5)] }, PLAYING), [{ from: 0, to: 4 }, { from: 4, to: 6 }]);
  assert.deepEqual(partsOf({ lines: [fails(0)] }, PLAYING), []);
});

function whiteAt(seconds: number[], captions: Pick<Drawn, 'scripts'>): number[][] {
  const wide = captions.scripts.length * WIDTH;
  const line = fillLine({ ...captions, width: WIDTH, gap: 0, scale: 1, shots: [], full: '' }, { ...PLAYING, name: 'Test', turn: 0 });
  const colour = (shade: string, name: string): string => `color=${shade}:s=${wide}x${TALL}:r=${FPS}:d=${PLAYING.seconds},format=gbrp[${name}Test]`;
  const pictures = execFileSync('ffmpeg', ['-loglevel', 'error', '-filter_complex', [colour('black', 'drawn'), colour('white', 'full'), line].join(';'), '-map', '[barTest]', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { maxBuffer: Infinity });
  return seconds.map((second) => {
    const row = pictures.subarray((second * FPS * TALL + TALL - 1) * wide).subarray(0, wide);
    return captions.scripts.map((_, side) => row.subarray(side * WIDTH, (side + 1) * WIDTH).filter((shade) => shade > 127).length - LINE.margin);
  });
}

await test('the line fills while the clip plays, and a side that fails keeps pace until then and leaves the rest to the drawing', () => {
  const stopped = { steps: 3, lines: [step(0), fails(3)] };
  const whole = { steps: 3, lines: [step(0), step(3), step(5)] };
  const seen = whiteAt([2, 5, 8, 9.96], { scripts: [stopped, whole] });
  const pitch = PART + LINE.gap;
  const wanted = [[0.5, 0.5], [0, 1.5], [0, 2.5], [0, 3]];
  for (const [i, sides] of seen.entries()) for (const [side, white] of sides.entries()) assert.ok(Math.abs(white - pitch * (wanted[i]?.[side] ?? 0)) <= 3, `${white} at ${i}, side ${side}`);
});
