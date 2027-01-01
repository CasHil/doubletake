import assert from 'node:assert/strict';
import test from 'node:test';
import { framesOf, type Part } from './encode.ts';

const FPS = 25;
const part = (endsAt: number, titles: number[]): Part => ({ titles: titles.map((at, n) => ({ text: `Part ${n}`, at })), folder: '', shots: [], endsAt, window: { width: 800, height: 600 } });

await test('with titles, a run lasts until its last title was on screen long enough to read', () => {
  const parts = [part(2, [0, 2.4, 3.1]), part(1, [0])];
  const [first = 0] = parts.map((one, n) => framesOf(one, n, parts, { titles: true }));
  assert.ok(first / FPS >= 0.8 + 3.1 + 1.5);
});

await test('without titles, a run ends where its steps end', () => {
  const parts = [part(2, [0, 2.4, 3.1]), part(1, [0])];
  assert.equal(framesOf(parts[0] as Part, 0, parts, { titles: false }), Math.ceil((0.8 + 2 + 0.6) * FPS));
});

await test('a run whose titles come early keeps its length', () => {
  const parts = [part(5, [0, 1]), part(1, [0])];
  assert.equal(framesOf(parts[0] as Part, 0, parts, { titles: true }), Math.ceil((0.8 + 5 + 0.6) * FPS));
});
