import assert from 'node:assert/strict';
import test from 'node:test';
import { runsIn } from './runs.ts';

const COUNT = '1. **Count**\n   Given /\n   - When type "4" into "People"\n   - And wait 1s\n';

await test('a part without a page goes on where the last one stopped', () => {
  const [run, ...others] = runsIn(`## Criteria\n\n${COUNT}2. **Split**\n   - When click "Split"\n3. **Check**\n   - Then see "€20"\n`);
  assert.deepEqual(others, []);
  assert.deepEqual(run?.titles, [{ text: 'Count', step: 0 }, { text: 'Split', step: 2 }, { text: 'Check', step: 3 }]);
  assert.deepEqual(run?.criterion.steps.map(({ verb }) => verb), ['type', 'wait', 'click', 'see']);
});

await test('a part with a page of its own starts again', () => {
  const runs = runsIn(`## Criteria\n\n${COUNT}2. **Phone**\n   Given / (phone)\n   - Then see "€80"\n`);
  assert.deepEqual(runs.map(({ titles }) => titles), [[{ text: 'Count', step: 0 }], [{ text: 'Phone', step: 0 }]]);
});

await test('the first part needs a page, and a mistake in a later part is not skipped', () => {
  assert.throws(() => runsIn('## Criteria\n\n1. **Split**\n   - When click "Split"\n'), /^Error: "Split": No "Given" line/);
  assert.throws(() => runsIn(`## Criteria\n\n${COUNT}2. **Split**\n   - When clikc "Split"\n`), /"Split": /);
});
