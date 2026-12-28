import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { withApp } from '../fixture/app.ts';
import { watchClips } from '../fixture/clip.ts';
import { clipAt, criterion, out, widthsOf } from '../fixture/takes.ts';
import { recordTake } from './take.ts';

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
    assert.equal(await played('/sale', 'not see "Old banner"', 'go to "/"', 'see "Share this page"'), '/sale answered 404, and no step sees anything on that page.');
    await withApp(true, async (other) => {
      assert.equal(await played(`/away?to=${other}/`, 'see "Share"'), `/away?to=${other}/ went to ${new URL(other).host}, which isn't the app.`);
      assert.equal(await played(`/deletes?to=${other}/`, 'click "Members"', 'not see "Orders"'), `The page went to ${new URL(other).host}, which isn't the app, so what is missing there says nothing.`);
      assert.equal(await played(`/deletes?to=${other}/`, 'click "Members"', 'see "Share this page"'), 'held: true');
    });
    assert.equal(await played('/deletes', 'click "Delete"', 'not see "Error"'), 'The app stopped answering at /drop.');
    assert.equal(await played('/waiting?/slowly', 'not see "Slow news"'), 'held: false');
    assert.equal(await played('/waiting?/hang', 'not see "Missing"'), 'A request was still waiting for an answer after 25 seconds, so what is missing says nothing.');
    assert.equal(await played('/waiting?/stream', 'not see "Missing"'), 'held: true');
    assert.equal(await played('/waiting?/hang', 'go to "/pricing"', 'not see "Missing"'), 'held: true');
    assert.equal(await played('/away?to=/pricing', 'see "Prices"'), 'held: true');
    assert.equal(await played('/deletes', 'click "Delete"', 'see "Welcome"'), 'The app stopped answering at /drop.');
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
