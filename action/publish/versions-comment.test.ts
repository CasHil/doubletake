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
  assert.ok(comment.includes(`<img src="${AT}/versions.webp?raw=true" width="520" alt="Now, and A: Type it, B: Count &#60;up&#62;">`));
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
