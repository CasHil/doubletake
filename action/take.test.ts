import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { parseCriteria, type Criterion } from '../format/criteria.ts';
import { newLook, type Spot } from './focus.ts';
import { withApp } from './fixture/app.ts';
import { watchClips } from './fixture/clip.ts';
import { recordTake } from './take.ts';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-take-'));
process.on('exit', () => { if (!process.env['KEEP_CLIPS']) fs.rmSync(out, { recursive: true, force: true }); });

const clipAt = (name: string): string => path.join(out, name);

function criterion(given: string, ...steps: string[]): Criterion {
  const parsed = parseCriteria(`## Criteria\n1. A title\n   Given ${given}\n${steps.map((step) => `   - ${step}`).join('\n')}`).criteria[0];
  assert.ok(parsed);
  return parsed;
}

const widthsOf = async (...names: string[]): Promise<number[]> => (await watchClips(names.map(clipAt))).map(({ width }) => width);

await test('films a take that holds, and one that does not', async () => {
  const copies = criterion('/', 'When click "Copy"', 'Then see "Copied"');
  await withApp(true, async (origin) => {
    assert.deepEqual(await recordTake(copies, { origin, storageState: null, clip: clipAt('holds.webp') }), { clip: 'holds.webp', held: true, error: null });
  });
  await withApp(false, async (origin) => {
    const take = await recordTake(copies, { origin, storageState: null, clip: clipAt('fails.webp') });
    assert.deepEqual(take, { clip: 'fails.webp', held: false, error: 'Expected to see "Copied", but it isn\'t on the page.' });
  });
  assert.deepEqual(fs.readdirSync(out).toSorted(), ['fails.webp', 'holds.webp']);
});

await test('a step that fails on a page that is not there says so', async () => {
  await withApp(false, async (origin) => {
    const take = await recordTake(criterion('/pricing', 'see "Prices"'), { origin, storageState: null, clip: clipAt('missing.webp') });
    assert.deepEqual(take, { clip: 'missing.webp', held: false, error: 'Expected to see "Prices", but it isn\'t on the page. /pricing answered 404.' });
  });
  fs.rmSync(clipAt('missing.webp'));
});

await test('the message names the address that was refused, also when the page changed its own address', async () => {
  const server = http.createServer((_, response) => { response.writeHead(403, { 'content-type': 'text/html' }).end("<script>history.pushState(null, '', '/moved')</script>No entry"); });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  assert.ok(address !== null && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  const take = await recordTake(criterion('/members', 'see "Prices"'), { origin, storageState: null, clip: clipAt('members.webp') });
  assert.equal(take.error, 'Expected to see "Prices", but it isn\'t on the page. /members answered 403.');
  server.closeAllConnections();
  server.close();
  fs.rmSync(clipAt('members.webp'));
});

await test('captions sit in a bar below the page, and the last one has the colour of the outcome', async () => {
  const [holds, fails] = await watchClips([clipAt('holds.webp'), clipAt('fails.webp')]);
  assert.ok(holds && fails);
  assert.deepEqual([holds.width, fails.width, holds.height], [1040, 1280, 800 + 152]);
  for (const { seconds } of [holds, fails]) assert.ok(seconds > 4 && seconds < 20, `a clip lasts ${seconds} seconds`);
  const [[red = 0, green = 0], [failRed = 0, failGreen = 0]] = [holds.last.corner, fails.last.corner];
  assert.ok(green > red + 40, `holds ends on rgb ${red}, ${green}`);
  assert.ok(failRed > failGreen + 40, `fails ends on rgb ${failRed}, ${failGreen}`);
});

await test('a question of the browser itself is answered with OK, and the clip says so', async () => {
  await withApp(true, async (origin) => {
    const take = await recordTake(criterion('/ask', 'click "Cancel"', 'see "It is cancelled"'), { origin, storageState: null, clip: clipAt('ask.webp') });
    assert.deepEqual(take, { clip: 'ask.webp', held: true, error: null });
  });
  if (!process.env['KEEP_CLIPS']) fs.rmSync(clipAt('ask.webp'));
});

await test('a question while the first page loads is answered too', async () => {
  await withApp(true, async (origin) => {
    const take = await recordTake(criterion('/draft', 'see "It is restored"'), { origin, storageState: null, clip: clipAt('draft.webp') });
    assert.deepEqual(take, { clip: 'draft.webp', held: true, error: null });
  });
  if (!process.env['KEEP_CLIPS']) fs.rmSync(clipAt('draft.webp'));
});

async function endsLikeTheOther(address: string): Promise<void> {
  const look = newLook();
  const plan = criterion(address, 'see "slides 53 to 55"');
  const clip = clipAt(`before-${address.slice(1)}.webp`);
  await withApp(true, async (origin) => { await recordTake(plan, { origin, storageState: null, clip: clipAt(`after-${address.slice(1)}.webp`), look }); });
  assert.ok(look.scrolled?.some(({ top }) => top > 1000), JSON.stringify(look.scrolled));
  assert.equal(look.spots.length, 1);
  await withApp(false, async (origin) => { await recordTake(plan, { origin, storageState: null, clip, look }); });
  const [seen] = await watchClips([clip]);
  assert.equal(seen?.width, 1040);
  assert.notDeepEqual(seen.first.rows.slice(0, 800), seen.last.rows.slice(0, 800));
}

await test('a take that does not hold ends where the other one did, also when a part of the page scrolls', async () => {
  await Promise.all(['/long', '/inner'].map(endsLikeTheOther));
});

await test('the whole window shows when the steps say what should be gone, or end without looking', async () => {
  const plans = [criterion('/', 'click "Copy"', 'not see "Get lost"'), criterion('/', 'click "Copy"')];
  await withApp(true, async (origin) => { await Promise.all(plans.map((plan, i) => recordTake(plan, { origin, storageState: null, clip: clipAt(`open-${i}.webp`) }))); });
  assert.deepEqual(await widthsOf('open-0.webp', 'open-1.webp'), [1280, 1280]);
});

await test('the whole window shows when the change fails, or when its place was empty before', async () => {
  const copies = criterion('/', 'click "Copy"', 'see "Copied"');
  const look = newLook();
  await withApp(false, async (origin) => { await recordTake(copies, { origin, storageState: null, clip: clipAt('broke.webp'), look }); });
  await withApp(true, async (origin) => { await recordTake(copies, { origin, storageState: null, clip: clipAt('worked.webp'), look }); });
  const empty = { ...newLook(), spots: [{ x: 1000, y: 500, width: 80, height: 30 }], scrolled: [{ top: 0, left: 0 }] };
  await withApp(false, async (origin) => { await recordTake(criterion('/', 'click "Buy"', 'see "Bought"'), { origin, storageState: null, clip: clipAt('empty.webp'), look: empty }); });
  assert.deepEqual(await widthsOf('broke.webp', 'worked.webp', 'empty.webp'), [1280, 1280, 1280]);
});

async function holderOf(text: string): Promise<Spot | undefined> {
  const look = newLook();
  await withApp(true, async (origin) => { await recordTake(criterion('/far', `see "${text}"`), { origin, storageState: null, clip: clipAt(`${text}.webp`), look }); });
  return look.spots[0];
}

await test('a clip holds the whole dialog, and the start of the row that a step looks at', async () => {
  const [dialog, row] = [newLook(), newLook()];
  await withApp(true, async (origin) => {
    await recordTake(criterion('/far', 'click "Export"', 'see "1260 px"'), { origin, storageState: null, clip: clipAt('dialog.webp'), look: dialog });
    await recordTake(criterion('/far', 'see "Done"'), { origin, storageState: null, clip: clipAt('row.webp'), look: row });
  });
  const wide = dialog.spots.find(({ width }) => width > 700);
  assert.ok(wide && wide.height > 500, JSON.stringify(dialog.spots));
  assert.deepEqual(await holderOf('Filters'), { x: 800, y: 0, width: 480, height: 800 });
  assert.deepEqual(await holderOf('Chat'), { x: 980, y: 600, width: 300, height: 200 });
  const [first, last] = [row.spots[0], row.spots.at(-1)];
  assert.ok(first && last && first.x === 42 && last.x > 1100, JSON.stringify(row.spots));
  assert.ok(row.spots.every(({ y }) => y > 0 && y < 800), JSON.stringify(row.spots));
});

await test('a step that finds nothing to click does not hold', () =>
  withApp(false, async (origin) => {
    const take = await recordTake(criterion('/', 'click "Buy"'), { origin, storageState: null, clip: clipAt('button.webp') });
    assert.equal(take.held, false);
    assert.match(take.error ?? '', /Nothing on the page says "Buy"/);
  }));

await test('phone, dark and language are browser settings', () =>
  withApp(true, async (origin) => {
    const take = await recordTake(criterion('/ (phone, dark, nl)', 'see "Language: nl, night"'), { origin, storageState: null, clip: clipAt('phone.webp') });
    assert.equal(take.held, true, take.error ?? '');
    assert.deepEqual(await widthsOf('phone.webp'), [780]);
  }));

await test('an app that errors, freezes or stops answering could not run', async () => {
  await withApp(true, async (origin) => {
    const broken = await recordTake(criterion('/broken', 'see "x"'), { origin, storageState: null, clip: clipAt('broken.webp') });
    assert.deepEqual(broken, { clip: null, held: null, error: "/broken didn't load: the app answered 500." });
    const frozen = await recordTake(criterion('/freeze', 'click "Freeze"', 'see "Freeze"'), { origin, storageState: null, clip: clipAt('frozen.webp'), timeout: 9000 });
    assert.equal(frozen.held, null);
    assert.match(frozen.error ?? '', /froze/);
  });
  const down = await recordTake(criterion('/', 'see "x"'), { origin: 'http://127.0.0.1:9', storageState: null, clip: clipAt('down.webp') });
  assert.equal(down.held, null);
});

await test('a page that is gone, elsewhere or loses its app could not run', async () => {
  await withApp(true, async (origin) => {
    const played = async (given: string, ...steps: string[]): Promise<string | null> => {
      const { held, error } = await recordTake(criterion(given, ...steps), { origin, storageState: null, clip: clipAt('gone.webp') });
      return held === null ? error : `held: ${held}`;
    };
    assert.equal(await played('/sale', 'not see "Old banner"'), '/sale answered 404, and no step sees anything on that page.');
    assert.equal(await played('/sale', 'see "Not found"', 'not see "Old banner"'), 'held: true');
    await withApp(true, async (other) => {
      assert.equal(await played(`/away?to=${other}/`, 'see "Share"'), `/away?to=${other}/ went to ${new URL(other).host}, which isn't the app.`);
    });
    assert.equal(await played('/away?to=/pricing', 'see "Prices"'), 'held: true');
    assert.equal(await played('/cut-off', 'see "Welcome"'), 'The app stopped answering at /drop.');
  });
});

await test('a browser that crashes or is missing could not run', async () => {
  await withApp(true, async (origin) => {
    const playing = recordTake(criterion('/', 'wait 5s'), { origin, storageState: null, clip: clipAt('crash.webp') });
    setTimeout(() => { spawnSync('pkill', ['-KILL', '-P', String(process.pid)]); }, 3000);
    const { held, clip } = await playing;
    assert.deepEqual({ held, clip }, { held: null, clip: null });
  });
  process.env['CHROMIUM_PATH'] = '/nowhere/chromium';
  const missing = await recordTake(criterion('/', 'see "x"'), { origin: 'http://127.0.0.1:9', storageState: null, clip: clipAt('missing.webp') });
  delete process.env['CHROMIUM_PATH'];
  assert.equal(missing.held, null);
  assert.match(missing.error ?? '', /browser didn't start/);
});
