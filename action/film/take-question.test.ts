import test from 'node:test';
import assert from 'node:assert/strict';
import { withApp } from '../fixture/app.ts';
import { watchClips } from '../fixture/clip.ts';
import { clipAt, criterion } from '../fixture/takes.ts';
import { recordTake } from './take.ts';

await test('a question of the browser itself is answered with OK, and the clip says so', async () => {
  await withApp(true, async (origin) => {
    const take = await recordTake(criterion('/ask', 'click "Cancel"', 'see "It is cancelled"'), { origin, storageState: null, clip: clipAt('ask.webp') });
    assert.deepEqual(take, { clip: 'ask.webp', held: true, error: null });
  });
});

await test('a question while the first page loads is answered too', async () => {
  await withApp(true, async (origin) => {
    const take = await recordTake(criterion('/draft', 'see "It is restored"'), { origin, storageState: null, clip: clipAt('draft.webp') });
    assert.deepEqual(take, { clip: 'draft.webp', held: true, error: null });
  });
});

await test('a question after the verdict is answered, and the clip still ends on the verdict', async () => {
  await withApp(true, async (origin) => {
    const clip = clipAt('late.webp');
    const take = await recordTake(criterion('/late', 'click "Delete"'), { origin, storageState: null, clip });
    assert.equal(take.held, true);
    const [seen] = await watchClips([clip]);
    const [red = 0, green = 0] = seen?.last.corner ?? [];
    assert.ok(green > red + 40, `ends on rgb ${red}, ${green}`);
  });
});

await test('a prompt is answered with its default', async () => {
  await withApp(true, async (origin) => {
    const take = await recordTake(criterion('/name', 'click "Name"', 'see "Untitled"'), { origin, storageState: null, clip: clipAt('name.webp') });
    assert.deepEqual(take, { clip: 'name.webp', held: true, error: null });
  });
});
