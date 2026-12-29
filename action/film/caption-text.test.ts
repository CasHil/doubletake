import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStep } from '../../format/criteria.ts';
import { spoken } from './take.ts';

const said = (line: string): string => {
  const step = parseStep(line);
  assert.ok(!('error' in step), line);
  return spoken(step);
};

await test('a caption has no keyword, whatever follows it', () => {
  assert.equal(said('But not see "Error"'), 'Not see "Error"');
  assert.equal(said('Then: see "Total"'), 'See "Total"');
  assert.equal(said('Then, see "Total"'), 'See "Total"');
  assert.equal(said('And see "Total"'), 'See "Total"');
  assert.equal(said('see "Total"'), 'See "Total"');
});
