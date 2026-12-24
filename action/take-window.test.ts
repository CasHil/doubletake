import test from 'node:test';
import assert from 'node:assert/strict';
import { newLook } from './focus.ts';
import { withApp } from './fixture/app.ts';
import { watchClips } from './fixture/clip.ts';
import { clipAt, criterion, widthsOf } from './fixture/takes.ts';
import { recordTake } from './take.ts';

async function endsLikeTheOther(address: string): Promise<void> {
  const look = newLook();
  const plan = criterion(address, 'see "slides 53 to 55"');
  const clip = clipAt(`before-${address.slice(1)}.webp`);
  await withApp(true, async (origin) => { await recordTake(plan, { origin, storageState: null, clip: clipAt(`after-${address.slice(1)}.webp`), look }); });
  assert.ok(look.scrolled?.some(({ top }) => top > 1000), JSON.stringify(look.scrolled));
  assert.equal(look.spots.length, 1);
  await withApp(false, async (origin) => { await recordTake(plan, { origin, storageState: null, clip, look }); });
  const [seen] = await watchClips([clip]);
  assert.equal(seen?.width, 1040);
  assert.notDeepEqual(seen.first.rows.slice(0, 800), seen.last.rows.slice(0, 800));
}

await test('a take that does not hold ends where the other one did, also when a part of the page scrolls', async () => {
  await Promise.all(['/long', '/inner'].map(endsLikeTheOther));
});

await test('the whole window shows when the steps say what should be gone, or end without looking', async () => {
  const plans = [criterion('/', 'click "Copy"', 'not see "Get lost"'), criterion('/', 'click "Copy"')];
  await withApp(true, async (origin) => { await Promise.all(plans.map((plan, i) => recordTake(plan, { origin, storageState: null, clip: clipAt(`open-${i}.webp`) }))); });
  assert.deepEqual(await widthsOf('open-0.webp', 'open-1.webp'), [1280, 1280]);
});

await test('the whole window shows when the change fails, or when its place was empty before', async () => {
  const copies = criterion('/', 'click "Copy"', 'see "Copied"');
  const look = newLook();
  await withApp(false, async (origin) => { await recordTake(copies, { origin, storageState: null, clip: clipAt('broke.webp'), look }); });
  await withApp(true, async (origin) => { await recordTake(copies, { origin, storageState: null, clip: clipAt('worked.webp'), look }); });
  const empty = { ...newLook(), spots: [{ x: 1000, y: 500, width: 80, height: 30 }], scrolled: [{ top: 0, left: 0 }] };
  await withApp(false, async (origin) => { await recordTake(criterion('/', 'click "Buy"', 'see "Bought"'), { origin, storageState: null, clip: clipAt('empty.webp'), look: empty }); });
  assert.deepEqual(await widthsOf('broke.webp', 'worked.webp', 'empty.webp'), [1280, 1280, 1280]);
});
