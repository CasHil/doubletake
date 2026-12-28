import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareEnds, type End } from './end-pictures.ts';
import { toPng } from './pixels.ts';

const [WIDTH, HEIGHT] = [600, 200];
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-ends-'));
process.on('exit', () => { fs.rmSync(out, { recursive: true, force: true }); });

async function lineAt(top: number, colour = 20, height = 6): Promise<End> {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 3, 250);
  for (let y = top; y < top + height; y += 1) pixels.fill(colour, (y * WIDTH + 200) * 3, (y * WIDTH + 300) * 3);
  return { picture: await toPng({ width: WIDTH, height: HEIGHT, pixels }) };
}

const lookOf = async (before: End | undefined, after: End | undefined): Promise<string | undefined> => (await compareEnds(1, { before: { held: true, end: before }, after: { held: true, end: after } }, out))?.look;

await test('an end that moved by a pixel looks the same, and one with another colour or place is different', async () => {
  const line = await lineAt(80);
  assert.equal(await lookOf(line, line), 'same');
  assert.equal(await lookOf(line, await lineAt(81)), 'same');
  assert.equal(await lookOf(line, await lineAt(80, 60)), 'different');
  assert.equal(await lookOf(await lineAt(80, 20, 1), await lineAt(80, 60, 1)), 'different');
  assert.equal(await lookOf(line, await lineAt(90)), 'different');
  assert.deepEqual(fs.readdirSync(out).toSorted(), ['1-end-after.png', '1-end-before.png', '1-end-spot-1-after.png', '1-end-spot-1-before.png']);
});

await test('letters that the browser drew in two ways look the same', async () => {
  const [one, other] = ['a', 'b'].map((name) => ({ picture: fs.readFileSync(path.join(import.meta.dirname, `../fixture/letters-${name}.png`)) }));
  assert.notDeepEqual(one, other);
  assert.deepEqual([await lookOf(one, other), await lookOf(other, one)], ['same', 'same']);
});

await test('an end that could not be photographed is unchecked, and one that was not reached is not compared', async () => {
  assert.equal(await lookOf({ problem: 'It moved.' }, await lineAt(80)), 'unchecked');
  assert.equal(await lookOf(await lineAt(80), { problem: 'It moved.' }), 'unchecked');
  assert.equal(await lookOf(undefined, await lineAt(80)), undefined);
});

await test('the end of a take that could not run after all is not compared', async () => {
  const [good, broken] = [{ held: true, end: await lineAt(80) }, { held: null, end: await lineAt(90) }];
  assert.equal(await compareEnds(1, { before: broken, after: good }, out), null);
  assert.equal(await compareEnds(1, { before: good, after: broken }, out), null);
});
