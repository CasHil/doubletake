import assert from 'node:assert/strict';
import test from 'node:test';
import { saysLoading } from './loading.ts';

await test('a line that only says that the page is loading counts, and any other line does not', () => {
  for (const line of ['Loading', 'Loading...', 'Loading…', 'Loading your orders…', 'Please wait for our next drop…', 'LOADING..', 'Please wait...', 'Bezig met laden…', 'Laden...', 'Wird geladen…', '読み込み中…']) assert.equal(saysLoading(['Weather', line]), line);
  for (const line of ['Loading docks', 'Loading screens that feel fast', 'Read more...', 'Please wait to be seated', 'Laden', 'Loading a lorry. Then we drive...', 'Uploading...', '']) assert.equal(saysLoading([line]), null, line);
});
