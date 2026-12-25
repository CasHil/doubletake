import assert from 'node:assert/strict';
import test from 'node:test';
import { appOfMany } from './settings.ts';

await test('the name of an app and the list of all apps belong together', () => {
  assert.equal(appOfMany(null, null), null);
  assert.deepEqual(appOfMany('shop', 'shop, admin,'), { name: 'shop', all: ['shop', 'admin'] });
  for (const [name, all] of [['shop', null], [null, 'shop, admin'], ['shop', 'admin']] as const) assert.throws(() => appOfMany(name, all), /set "app" to the name of this one/);
  assert.throws(() => appOfMany('shop', 'shop, ../admin'), /can't be the name of an app/);
});
