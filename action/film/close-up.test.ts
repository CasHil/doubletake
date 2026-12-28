import test from 'node:test';
import assert from 'node:assert/strict';
import { closeUpOf } from './close-up.ts';

const desktop = { width: 1280, height: 800 };

await test('the clip closes in on what the steps touch, and stays inside the page', () => {
  assert.deepEqual(closeUpOf([{ x: 600, y: 390, width: 80, height: 20 }], desktop), { x: 380, y: 200, width: 520, height: 400 });
  assert.deepEqual(closeUpOf([{ x: 0, y: 0, width: 80, height: 20 }], desktop), { x: 0, y: 0, width: 520, height: 400 });
  assert.deepEqual(closeUpOf([{ x: 1200, y: 780, width: 80, height: 20 }], desktop), { x: 760, y: 400, width: 520, height: 400 });
});

await test('it holds every step, and shows the whole page when there is nothing to close in on', () => {
  const far = [{ x: 100, y: 100, width: 100, height: 20 }, { x: 900, y: 300, width: 100, height: 20 }];
  assert.deepEqual(closeUpOf(far, desktop), { x: 60, y: 10, width: 980, height: 400 });
  assert.deepEqual(closeUpOf([...far, { x: 100, y: 2000, width: 100, height: 20 }], desktop), { x: 0, y: 0, ...desktop });
  assert.deepEqual(closeUpOf([], desktop), { x: 0, y: 0, ...desktop });
  assert.deepEqual(closeUpOf([{ x: 0, y: 900, width: 10, height: 10 }], desktop), { x: 0, y: 0, ...desktop });
  assert.deepEqual(closeUpOf([{ x: 10, y: 10, width: 10, height: 10 }], { width: 390, height: 844 }), { x: 0, y: 0, width: 390, height: 844 });
});
