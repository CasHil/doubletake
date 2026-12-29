import test from 'node:test';
import assert from 'node:assert/strict';
import { newFraming, type Spot } from './close-up.ts';
import { editTogether, type Reel } from './edit.ts';
import { filmTake } from './take.ts';
import { withApp } from '../fixture/app.ts';
import { watchClips } from '../fixture/clip.ts';
import { clipAt, criterion, recordTake, widthsOf } from '../fixture/takes.ts';

async function endsLikeTheOther(address: string): Promise<void> {
  const look = newFraming();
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
  await withApp(false, async (origin) => { await recordTake(copies, { origin, storageState: null, clip: clipAt('broke.webp') }); });
  const empty = { ...newFraming(), spots: [{ x: 1000, y: 500, width: 80, height: 30 }], scrolled: [{ top: 0, left: 0 }] };
  await withApp(false, async (origin) => { await recordTake(criterion('/', 'click "Buy"', 'see "Bought"'), { origin, storageState: null, clip: clipAt('empty.webp'), look: empty }); });
  assert.deepEqual(await widthsOf('broke.webp', 'empty.webp'), [1280, 1280]);
});

await test('both sides show the whole window when a step fails after the change and holds before it', async () => {
  const look = newFraming();
  const reels: Reel[] = [];
  for (const [name, holds] of [['after', false], ['before', true]] as const) {
    await withApp(holds, async (origin) => {
      const { reel } = await filmTake(criterion('/', 'click "Copy"', 'see "Copied"'), { origin, storageState: null, folder: clipAt(`kept-${name}`), look });
      assert.equal(reel?.held, holds);
      reels.push(reel);
    });
  }
  const [after, before] = reels;
  assert.ok(after && before);
  await editTogether([before, after], look, { sideBySide: clipAt('kept-side-by-side.webp'), stacked: clipAt('kept-stacked.webp') });
  assert.deepEqual(await widthsOf('kept-stacked.webp'), [1280]);
});

async function holderOf(text: string): Promise<Spot | undefined> {
  const look = newFraming();
  await withApp(true, async (origin) => { await recordTake(criterion('/far', `see "${text}"`), { origin, storageState: null, clip: clipAt(`${text}.webp`), look }); });
  return look.spots[0];
}

await test('a clip holds the whole dialog, and the start of the row that a step looks at', async () => {
  const [dialog, row] = [newFraming(), newFraming()];
  await withApp(true, async (origin) => {
    await recordTake(criterion('/far', 'click "Export"', 'see "1260 px"'), { origin, storageState: null, clip: clipAt('dialog.webp'), look: dialog });
    await recordTake(criterion('/far', 'see "Done"'), { origin, storageState: null, clip: clipAt('row.webp'), look: row });
  });
  const wide = dialog.spots.find(({ width }) => width > 700);
  assert.ok(wide && wide.height > 500, JSON.stringify(dialog.spots));
  assert.deepEqual(await holderOf('Filters'), { x: 800, y: 0, width: 480, height: 800 });
  assert.deepEqual(await holderOf('Chat'), { x: 980, y: 600, width: 300, height: 200 });
  const [first, last] = [row.spots[0], row.spots.at(-1)];
  assert.ok(first && last && first.x === 42 && last.x > 1100, JSON.stringify(row.spots));
  assert.ok(row.spots.every(({ y }) => y > 0 && y < 800), JSON.stringify(row.spots));
});

await test('a step that looks at something has no spot of its own, also after a click', async () => {
  await withApp(true, async (origin) => {
    const { reel } = await filmTake(criterion('/', 'click "Copy"', 'see "Copied"'), { origin, storageState: null, folder: clipAt('kept-own'), look: newFraming() });
    assert.deepEqual(reel?.moments.map(({ own }) => own !== null), [true, false]);
  });
});
