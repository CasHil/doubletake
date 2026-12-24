import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseCriteria, type Criterion } from '../format/criteria.ts';
import { newLook } from './focus.ts';
import { withApp } from './fixture/app.ts';
import { recordTake } from './take.ts';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-take-'));
process.on('exit', () => { if (!process.env['KEEP_CLIPS']) fs.rmSync(out, { recursive: true, force: true }); });

const clipAt = (name: string): string => path.join(out, name);

function criterion(given: string, ...steps: string[]): Criterion {
  const parsed = parseCriteria(`## Criteria\n1. A title\n   Given ${given}\n${steps.map((step) => `   - ${step}`).join('\n')}`).criteria[0];
  assert.ok(parsed);
  return parsed;
}

function probe(file: string): { width: number; height: number; seconds: number } {
  const [size = '', seconds] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height:format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).split('\n');
  const [width, height] = size.split(',').map(Number);
  return { width: width ?? 0, height: height ?? 0, seconds: Number(seconds) };
}

function lastColour(file: string, fromBottom: number): number[] {
  return [...execFileSync('ffmpeg', ['-loglevel', 'error', '-sseof', '-0.2', '-i', file, '-vf', `crop=1:1:4:ih-${fromBottom}`, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])];
}

await test('films a take that holds, and one that does not', async () => {
  const copies = criterion('/', 'When click "Copy"', 'Then see "Copied"');
  await withApp(true, async (origin) => {
    assert.deepEqual(await recordTake(copies, { origin, storageState: null, clip: clipAt('holds.gif') }), { clip: 'holds.gif', held: true, error: null });
  });
  await withApp(false, async (origin) => {
    const take = await recordTake(copies, { origin, storageState: null, clip: clipAt('fails.gif') });
    assert.deepEqual(take, { clip: 'fails.gif', held: false, error: 'Expected to see "Copied", but it isn\'t on the page.' });
  });
  for (const [name, wide] of [['holds.gif', 520], ['fails.gif', 720]] as const) {
    const { width, seconds } = probe(clipAt(name));
    assert.equal(width, wide);
    assert.ok(seconds > 2 && seconds < 20, `${name} lasts ${seconds} seconds`);
  }
  assert.deepEqual(fs.readdirSync(out).toSorted(), ['fails.gif', 'holds.gif']);
});

await test('captions sit in a bar below the page, and the last one has the colour of the outcome', () => {
  const [red = 0, green = 0] = lastColour(clipAt('holds.gif'), 4);
  assert.ok(green > red + 40, `holds ends on rgb ${red}, ${green}`);
  const [failRed = 0, failGreen = 0] = lastColour(clipAt('fails.gif'), 4);
  assert.ok(failRed > failGreen + 40, `fails ends on rgb ${failRed}, ${failGreen}`);
  assert.equal(probe(clipAt('holds.gif')).height, 400 + 60);
});

async function endsLikeTheOther(address: string): Promise<void> {
  const look = newLook();
  const plan = criterion(address, 'see "slides 53 to 55"');
  const clip = clipAt(`before-${address.slice(1)}.gif`);
  await withApp(true, async (origin) => { await recordTake(plan, { origin, storageState: null, clip: clipAt(`after-${address.slice(1)}.gif`), look }); });
  assert.ok(look.scrolled?.some(({ top }) => top > 1000), JSON.stringify(look.scrolled));
  assert.equal(look.spots.length, 1);
  await withApp(false, async (origin) => { await recordTake(plan, { origin, storageState: null, clip, look }); });
  assert.equal(probe(clip).width, 520);
  const lines = (moment: string): number[] => {
    const page = execFileSync('ffmpeg', ['-loglevel', 'error', ...moment.split(' '), '-i', clip, '-vf', 'crop=240:400:0:0,scale=1:400', '-frames:v', '1', '-pix_fmt', 'gray', '-f', 'rawvideo', '-']);
    return [...page].flatMap((shade, row) => (shade < 245 ? [row] : []));
  };
  assert.notDeepEqual(lines('-ss 0'), lines('-sseof -0.2'));
}

await test('a take that does not hold ends where the other one did, also when a part of the page scrolls', async () => {
  await Promise.all(['/long', '/inner'].map(endsLikeTheOther));
});

await test('the whole window shows when the steps say what should be gone, or end without looking', async () => {
  const plans = [criterion('/', 'click "Copy"', 'not see "Get lost"'), criterion('/', 'click "Copy"')];
  await withApp(true, async (origin) => { await Promise.all(plans.map((plan, i) => recordTake(plan, { origin, storageState: null, clip: clipAt(`open-${i}.gif`) }))); });
  assert.deepEqual([0, 1].map((i) => probe(clipAt(`open-${i}.gif`)).width), [720, 720]);
});

await test('the whole window shows when the change fails, or when its place was empty before', async () => {
  const copies = criterion('/', 'click "Copy"', 'see "Copied"');
  const look = newLook();
  await withApp(false, async (origin) => { await recordTake(copies, { origin, storageState: null, clip: clipAt('broke.gif'), look }); });
  await withApp(true, async (origin) => { await recordTake(copies, { origin, storageState: null, clip: clipAt('worked.gif'), look }); });
  const empty = { ...newLook(), spots: [{ x: 1000, y: 500, width: 80, height: 30 }], scrolled: [{ top: 0, left: 0 }] };
  await withApp(false, async (origin) => { await recordTake(criterion('/', 'click "Buy"', 'see "Bought"'), { origin, storageState: null, clip: clipAt('empty.gif'), look: empty }); });
  assert.deepEqual(['broke.gif', 'worked.gif', 'empty.gif'].map((name) => probe(clipAt(name)).width), [720, 720, 720]);
});

await test('a step that finds nothing to click does not hold', () =>
  withApp(false, async (origin) => {
    const take = await recordTake(criterion('/', 'click "Buy"'), { origin, storageState: null, clip: clipAt('button.gif') });
    assert.equal(take.held, false);
    assert.match(take.error ?? '', /Nothing on the page says "Buy"/);
  }));

await test('phone, dark and language are browser settings', () =>
  withApp(true, async (origin) => {
    const take = await recordTake(criterion('/ (phone, dark, nl)', 'see "Language: nl, night"'), { origin, storageState: null, clip: clipAt('phone.gif') });
    assert.equal(take.held, true, take.error ?? '');
    assert.equal(probe(clipAt('phone.gif')).width, 390);
  }));

await test('an app that errors, freezes or stops answering could not run', async () => {
  await withApp(true, async (origin) => {
    const broken = await recordTake(criterion('/broken', 'see "x"'), { origin, storageState: null, clip: clipAt('broken.gif') });
    assert.deepEqual(broken, { clip: null, held: null, error: "/broken didn't load: the app answered 500." });
    const frozen = await recordTake(criterion('/freeze', 'click "Freeze"', 'see "Freeze"'), { origin, storageState: null, clip: clipAt('frozen.gif'), timeout: 9000 });
    assert.equal(frozen.held, null);
    assert.match(frozen.error ?? '', /froze/);
  });
  const down = await recordTake(criterion('/', 'see "x"'), { origin: 'http://127.0.0.1:9', storageState: null, clip: clipAt('down.gif') });
  assert.equal(down.held, null);
});

await test('a browser that crashes or is missing could not run', async () => {
  await withApp(true, async (origin) => {
    const playing = recordTake(criterion('/', 'wait 5s'), { origin, storageState: null, clip: clipAt('crash.gif') });
    setTimeout(() => { spawnSync('pkill', ['-KILL', '-P', String(process.pid)]); }, 3000);
    const { held, clip } = await playing;
    assert.deepEqual({ held, clip }, { held: null, clip: null });
  });
  process.env['CHROMIUM_PATH'] = '/nowhere/chromium';
  const missing = await recordTake(criterion('/', 'see "x"'), { origin: 'http://127.0.0.1:9', storageState: null, clip: clipAt('missing.gif') });
  delete process.env['CHROMIUM_PATH'];
  assert.equal(missing.held, null);
  assert.match(missing.error ?? '', /browser didn't start/);
});
