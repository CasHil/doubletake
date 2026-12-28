import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStep } from '../../format/criteria.ts';
import { shortly, spoken } from './take.ts';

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

await test('the caption of a failed step says what is on the page, not what was expected', () => {
  const captions = {
    'Expected not to see "Sold out", but it is on the page.': '"Sold out" is on the page',
    'Expected not to see "Rome", but a field shows it.': 'A field shows "Rome"',
    'Expected to see "Saved, but it is late", but it isn\'t on the page.': '"Saved, but it is late" isn\'t on the page',
    'Expected to see "Total: $& it", but a part of it is cut off.': 'A part of "Total: $& it" is cut off',
    'Expected to see a picture named "hero", but it didn\'t load.': 'The picture "hero" didn\'t load',
    'Expected to see a picture named "hero", but no visible picture has it in its file name.': 'No visible picture has "hero" in its file name',
    'Expected a number for "Size", not "big".': 'Expected a number for "Size", not "big".',
    'Nothing on the page says "Buy".': 'Nothing on the page says "Buy".',
  };
  for (const [reason, caption] of Object.entries(captions)) assert.equal(shortly(reason), caption);
});
