import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { withBrowser } from '../browser/launch.ts';
import { BAR_HEIGHT, changeTogether, drawCaptions, saidAt, startCaptions, type Script } from './captions.ts';
import { LINE } from './progress.ts';
import type { Shot } from './screencast.ts';

const shadesOf = (shot: Shot | undefined): Buffer => execFileSync('ffmpeg', ['-loglevel', 'error', '-i', shot?.file ?? '', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1']);

const room = (shades: Buffer): Buffer => shades.subarray(380 * (BAR_HEIGHT - LINE.room));

const step = (text: string, at: number) => ({ text, tone: 'step' as const, at });
const failing = { text: 'Nothing on the page says "Total"', tone: 'fails' as const };

await test('a side that fails or holds says so when the other side starts its next step', () => {
  const after = [step('Click "Save"', 0), step('See "Total"', 3), { text: 'It holds', tone: 'holds' as const, at: 6 }];
  assert.deepEqual(changeTogether([step('Click "Save"', 0), { ...failing, at: 1 }], after).map(({ at }) => at), [0, 3]);
  assert.deepEqual(changeTogether(after, [step('Click "Save"', 0), { ...failing, at: 1 }]), after);
});

await test('both sides share the words until one of them says something else', () => {
  const scripts = [[step('Click "Save"', 0), { ...failing, at: 3 }], [step('Click "Save"', 0), step('See "Total"', 3)]].map((lines) => ({ lines, steps: 2 }));
  assert.deepEqual([0, 3].map((at) => saidAt(scripts, at).map(({ line }) => line.text)), [['Click "Save"'], [failing.text, 'See "Total"']]);
  assert.equal(saidAt(scripts.slice(0, 1), 0).length, 1);
});

const lineIn = (picture: Buffer): Buffer => picture.subarray(380 * (BAR_HEIGHT - LINE.room / 2), 380 * (BAR_HEIGHT - LINE.room / 2 + 1));

async function drawnLines(lines: Script['lines']): Promise<{ full: Buffer; first: Buffer; last: Buffer; all: Buffer[] }> {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-captions-'));
  const { shots, full } = await withBrowser((browser) => drawCaptions(browser, [{ steps: 3, lines }], { width: 380, gap: 0, scale: 1 }, folder));
  const all = shots.map(shadesOf);
  const [first = Buffer.alloc(0), last = Buffer.alloc(0)] = [all[0], all.at(-1)];
  const whole = shadesOf({ file: full, at: 0 });
  await fs.rm(folder, { recursive: true });
  return { full: whole, first, last, all };
}

await test('the words and colours of the bar never cover the line for how far the clip is', async () => {
  const { full, first, all } = await drawnLines([step('Click "Save"', 0), { text: 'It holds', tone: 'holds', at: 1 }]);
  assert.ok(room(full).filter((shade) => shade > 250).length > 300 && all.length > 5);
  assert.equal(room(first).filter((shade) => shade > 250).length, 0);
  assert.ok(all.every((shades) => room(shades).equals(room(first))));
});

await test('a side that fails marks the step it stopped at, and thins out the steps it never did', async () => {
  const { full, first, last } = await drawnLines([step('Click "Save"', 0), step('See "Total"', 1), { ...failing, at: 2 }]);
  const pitch = (380 - 2 * LINE.margin + LINE.gap) / 3;
  const inPart = (picture: Buffer, part: number): number | undefined => lineIn(picture)[Math.round(LINE.margin + pitch * (part + 0.3))];
  const thickness = (picture: Buffer, part: number): number => room(picture).filter((shade, i) => i % 380 === Math.round(LINE.margin + pitch * (part + 0.3)) && shade > 60).length;
  assert.equal(inPart(last, 0), inPart(full, 0));
  assert.ok(![inPart(full, 1), inPart(first, 1)].includes(inPart(last, 1)));
  assert.deepEqual([0, 1, 2].map((part) => thickness(last, part)), [6, 6, 2]);
  assert.deepEqual([0, 1, 2].map((part) => thickness(first, part)), [6, 6, 6]);
});

await test('a long failure can be read to its last word on a phone', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-captions-'));
  await withBrowser(async (browser) => {
    const drawn = async (text: string): Promise<Buffer> => {
      const captions = startCaptions(1);
      captions.say(text, 'fails');
      const { shots: [shot] } = await drawCaptions(browser, [captions], { width: 380, gap: 0, scale: 1 }, folder);
      return fs.readFile(shot?.file ?? '');
    };
    const message = 'Expected "Express" in "Delivery", but it only has "Standard", "Next day", "Pick up in a store", ';
    assert.notDeepEqual(await drawn(`${message}"Evening".`), await drawn(`${message}"Morning".`));
  });
  await fs.rm(folder, { recursive: true });
});
