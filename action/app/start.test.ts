import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { appAt, appFrom, type Commands } from './start.ts';
import { withApp } from '../fixture/app.ts';

const ready = { path: '/', loginAllowed: false };

const commands = (changes: Partial<Commands> = {}): Commands => ({
  directory: fileURLToPath(new URL('../fixture/pr', import.meta.url)),
  build: null,
  start: 'node server.ts',
  port: 4391,
  ready,
  buildTimeout: 5000,
  startTimeout: 10_000,
  ...changes,
});

const answers = (origin: string): Promise<boolean> => fetch(origin).then(() => true, () => false);

await test('builds and starts an app, then stops it with everything it started', async () => {
  const app = await appFrom(commands({ build: 'test "$PORT" = 4391', start: 'node server.ts & wait' }))();
  assert.equal(app.origin, 'http://localhost:4391');
  assert.equal(await answers(app.origin), true);
  await app.stop();
  assert.equal(await answers(app.origin), false);
});

await test('an app that ignores the polite stop is killed', async () => {
  const app = await appFrom(commands({ start: "trap '' TERM; node server.ts & while true; do sleep 1; done" }))();
  await app.stop();
  assert.equal(await answers(app.origin), false);
});

await test('a start that fails says why', async () => {
  await assert.rejects(appFrom(commands({ build: 'exit 3' }))(), /The build command exited with code 3/);
  await assert.rejects(appFrom(commands({ build: 'sleep 30', buildTimeout: 200 }))(), /The build command ran over 0.2 seconds/);
  await assert.rejects(appFrom(commands({ start: 'exit 4' }))(), /The start command exited with code 4 before the app was ready/);
  await assert.rejects(appFrom(commands({ start: 'sleep 30', startTimeout: 300 }))(), /wasn't ready within 0.3 seconds/);
  await assert.rejects(appFrom(commands({ ready: { ...ready, path: '/nowhere' }, startTimeout: 1500 }))(), /it answered 404\. If the app lives at another path than \/nowhere, such as \/blog\/, set "ready-path" to that\./);
  await assert.rejects(appFrom(commands({ directory: '/nowhere' }))(), /The start command .*ENOENT/);
});

await test('an app that starts with an error points to the log', async () => {
  await assert.rejects(appFrom(commands({ ready: { ...ready, path: '/broken' }, startTimeout: 1500 }))(), /it answered 500\. Look in the log/);
});

await test('an app on another port, or behind a login, gets the setting to change', async () => {
  await assert.rejects(appFrom(commands({ start: 'PORT=4389 node server.ts', startTimeout: 1500 }))(), /listen on \$PORT, which is 4391\?/);
  await withApp(true, async (origin) => {
    await assert.rejects(appAt(origin, { ...ready, path: '/private' }, 300)(), /it answered 401\. If it needs a login, write a "setup" script/);
  });
});

await test('a port in use is refused, so one branch is never filmed as the other', async () => {
  const app = await appFrom(commands())();
  try {
    await assert.rejects(appFrom(commands())(), /Port 4391 is already in use.* set another "port"/);
  } finally {
    await app.stop();
  }
});

await test('an address has to answer', () =>
  withApp(true, async (origin) => {
    assert.equal((await appAt(`${origin}/some/page`, ready)()).origin, origin);
    await assert.rejects(appAt('http://127.0.0.1:9', ready, 100)(), /Is that the address in "base-url" or "pr-url"/);
    await assert.rejects(appAt('file:///etc/passwd', ready)(), /isn't an http or https address/);
  }));
