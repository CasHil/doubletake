import assert from 'node:assert/strict';
import test from 'node:test';
import { choiceFrom, originOf } from './choice.ts';
import { criteriaIn } from './keep.ts';

const BODY = '## Criteria\n\n1. **Search**\n   Given /\n   - Then see "Tea"\n2. **Pay**\n   Given /\n   - Then see "Paid"\n';
const APP = 'http://localhost:3000';
const HELP = `The checks of this pull request:\n  1. Search\n  2. Pay\n\nRun for example:\n  npx @cashil/doubletake to-playwright --check 1 --app ${APP}`;
const choose = (check?: string, app?: string): ReturnType<typeof choiceFrom> => choiceFrom(criteriaIn(BODY), { check, app });

await test('a check and an address are all it needs', () => {
  assert.deepEqual(choose('2', `${APP}/shop`), { n: 2, url: APP });
});

await test('what is missing or wrong comes with the checks and the whole command', () => {
  assert.throws(() => choose(undefined, APP), { message: `--check is missing: the number of the check to turn into a test.\n\n${HELP}` });
  assert.throws(() => choose('1'), { message: `--app is missing: the address where your app is running.\n\n${HELP}` });
  for (const wrong of ['0', '3', '1.5', '', 'Pay']) assert.throws(() => choose(wrong, APP), { message: `--check needs a number from 1 to 2.\n\n${HELP}` });
  assert.throws(() => choose('1', 'localhost:3000'), { message: `--app needs a full address, such as ${APP}.\n\n${HELP}` });
});

await test('an address keeps only its origin', () => {
  assert.equal(originOf('--app', 'https://example.com/shop?a=b'), 'https://example.com');
  for (const wrong of ['3000', 'ftp://localhost:3000', 'http://']) assert.throws(() => originOf('--old-app', wrong), /^Error: --old-app needs a full address/);
});
