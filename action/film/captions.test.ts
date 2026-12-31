import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { withBrowser } from '../browser/launch.ts';
import { BAR_HEIGHT, changeTogether, drawCaptions, saidAt, startCaptions } from './captions.ts';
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

await test('the words and colours of the bar never cover the line for how far the clip is', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-captions-'));
  const script = { steps: 3, lines: [step('Click "Save"', 0), { ...failing, at: 1 }] };
  const { shots, full } = await withBrowser((browser) => drawCaptions(browser, [script], { width: 380, gap: 0, scale: 1 }, folder));
  const [whole = Buffer.alloc(0), ...drawn] = [{ file: full, at: 0 }, ...shots].map(shadesOf);
  const [first = Buffer.alloc(0), ...later] = drawn.map(room);
  assert.ok(room(whole).filter((shade) => shade > 250).length > 300 && later.length > 5);
  assert.equal(first.filter((shade) => shade > 250).length, 0);
  assert.ok(later.every((shades) => shades.equals(first)));
  await fs.rm(folder, { recursive: true });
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
