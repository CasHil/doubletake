import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Results } from '../../format/results.ts';
import { filesOf } from './files.ts';

await test('the clip of a changed place is published along with its pictures', () => {
  const page: Results['pages'][number] = {
    path: '/', options: {}, look: 'different', reason: null, before: 'before.png', after: 'after.png', moreSpots: 0, words: [],
    spots: [{ before: 'spot-1-before.png', after: 'spot-1-after.png', clip: 'spot-1.webp' }, { before: 'spot-2-before.png', after: 'spot-2-after.png' }],
  };
  assert.deepEqual(filesOf({ criteria: [], pages: [page] }), ['results.json', 'before.png', 'after.png', 'spot-1-before.png', 'spot-1-after.png', 'spot-1.webp', 'spot-2-before.png', 'spot-2-after.png']);
});
