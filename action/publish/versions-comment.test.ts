import assert from 'node:assert/strict';
import test from 'node:test';
import type { Versions } from '../../format/versions.ts';
import { versionsComment } from './versions-comment.ts';

const place = { x: 0, y: 0, width: 1, height: 1 };
const version: Versions['versions'][number] = { letter: 'A', title: 'Type it', given: '/', steps: [], held: true, error: null, place };
const recorded: Versions = {
  version: 1, sha: 'a'.repeat(40), baseSha: 'b'.repeat(40), preview: null, problems: [], phone: true,
  clip: { file: 'versions.webp', width: 1216, height: 2788 }, now: { held: false, error: 'No button.', place },
  versions: [version, { ...version, letter: 'B', title: 'Count <up>', held: false, error: 'Expected to see "@anna"' }],
};
const AT = 'https://github.com/me/app/blob/abc/pr-7/aaaaaaa';

await test('shows the clip, asks for a letter, and says which version does not hold', () => {
  const comment = versionsComment(recorded, AT);
  assert.match(comment, /^<!-- doubletake -->\n### Pick a version: A or B\n/);
  assert.ok(comment.includes(`<img src="${AT}/versions.webp?raw=true" width="520" alt="Now, A: Type it, B: Count &#60;up&#62;">`));
  assert.match(comment, /> ❌ B, Count &#60;up&#62;: Expected to see /);
  assert.doesNotMatch(comment, /@anna|❌ A|No button/);
  assert.match(comment, /Until then there is nothing to merge/);
});

await test('asks for no pick when the versions cannot be compared, or their clip is missing', () => {
  const unread = versionsComment({ ...recorded, clip: null, problems: ['Give two or three.'] }, AT);
  assert.match(unread, /The versions can't be compared yet\n[^]*\[!CAUTION\]\n> Give two or three/);
  assert.doesNotMatch(unread, /Answer with a letter|<img/);
  assert.match(versionsComment(recorded, null), /The clip couldn't be published/);
});

await test('says what is missing from the clip, and offers only what can be seen in it', () => {
  const missing = { held: null, error: 'The app did not start.', place: null };
  const withoutNow = versionsComment({ ...recorded, now: missing, versions: [version, { ...version, ...missing, letter: 'B', title: 'Count up' }, { ...version, letter: 'C', title: 'Tap' }] }, AT);
  assert.match(withoutNow, /### Pick a version: A or C\n/);
  assert.match(withoutNow, /> ⚠️ Now: The app did not start[^]*> ⚠️ B, Count up: The app did not start/);
  assert.match(withoutNow, /alt="A: Type it, C: Tap"/);
  const nothing = versionsComment({ ...recorded, clip: null, now: missing, versions: [{ ...version, ...missing }] }, AT);
  assert.match(nothing, /can't be compared yet[^]*There is no clip of the versions[^]*⚠️ A, Type it: The app did not start/);
  const onlyNow = versionsComment({ ...recorded, versions: [{ ...version, ...missing }] }, AT);
  assert.match(onlyNow, /can't be compared yet[^]*alt="Now"/);
  for (const comment of [nothing, onlyNow]) assert.doesNotMatch(comment, /Answer with a letter/);
});
