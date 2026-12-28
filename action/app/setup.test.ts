import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser } from '../browser/launch.ts';
import { withApp } from '../fixture/app.ts';
import { setupStates, type StateFor } from './setup.ts';

const fixture = (name: string): string => fileURLToPath(new URL(`../fixture/${name}`, import.meta.url));

async function textOf(url: string, state: Awaited<ReturnType<StateFor>>): Promise<string> {
  assert.ok(state);
  return withBrowser(async (browser) => {
    const page = await browser.newPage({ storageState: state });
    await page.goto(url);
    return page.innerText('body');
  });
}

await test('what the setup script stores is there for every take, per set of options', () =>
  withApp(true, async (origin) => {
    process.env['FIXTURE_SESSION'] = '1';
    const stateFor = setupStates(fixture('setup.ts'), origin);
    const dark = stateFor({ dark: true });
    assert.equal(stateFor({ dark: true, kept: true }), dark);
    assert.match(await textOf(`${origin}/`, await dark), /stored dark/);
    assert.match(await textOf(`${origin}/`, await stateFor({})), /stored light/);
    assert.match(await textOf(`${origin}/account`, await dark), /Your account/);
  }));

await test('a failing setup script could not run, and its error stays in the log', async (t) => {
  const log = t.mock.method(console, 'error', () => undefined);
  const reason = { name: 'Error', message: 'The setup script failed. The log says why.' };
  await assert.rejects(setupStates(fixture('broken-setup.ts'), 'http://127.0.0.1:9')({}), reason);
  await assert.rejects(setupStates(fixture('missing.ts'), 'http://127.0.0.1:9')({}), reason);
  await assert.rejects(setupStates(fixture('app.ts'), 'http://127.0.0.1:9')({}), reason);
  assert.deepEqual(log.mock.calls.map((call) => /hunter2|Cannot find|default export/.exec(String(call.arguments[0]))?.[0]), ['hunter2', 'Cannot find', 'default export']);
});

await test('without a setup script every take starts clean', async () => {
  assert.equal(await setupStates(null, 'http://127.0.0.1:9')({}), null);
});
