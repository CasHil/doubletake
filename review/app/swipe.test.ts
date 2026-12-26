import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import { startDemo } from '../demo/main.ts';

const PORT = 4619;
const NEXT = 0.8;
const BACK = 0.1;
const SHRINK = 500;
const HOLD = 500;
const PATIENCE = 5000;
const executablePath = process.env['CHROMIUM_PATH'];
const COPY = 'Confirm when a product link is copied #128';
const FILTER = 'Filter chairs by colour #131';

function onScreen(): string {
  const feed = document.querySelector('#feed');
  const top = feed?.getBoundingClientRect().top ?? 0;
  const card = [...feed?.querySelectorAll('.card') ?? []].find((one) => Math.abs(one.getBoundingClientRect().top - top) < 2);
  const shown = [...card?.querySelectorAll('.context, .clips, .page, .text') ?? []].filter((step) => step.checkVisibility());
  return shown.map((step) => step.querySelector('h1, h3')?.lastChild?.parentElement?.innerText ?? '').join(' and ');
}

async function demo(t: TestContext): Promise<Browser> {
  const server = await startDemo(PORT);
  t.after(() => server.close());
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  t.after(() => browser.close());
  return browser;
}

async function openDemo(browser: Browser, width: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height: 700 }, isMobile: true, hasTouch: true });
  await page.route(/\/api\/prs\/(?!128\b)/, async (route) => {
    await page.locator('.card').first().waitFor();
    await route.continue();
  });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.locator('.card').nth(3).waitFor();
  return page;
}

async function shows(page: Page, wanted: string): Promise<void> {
  const deadline = Date.now() + PATIENCE;
  while ((await page.evaluate(onScreen)) !== wanted && Date.now() < deadline) await page.waitForTimeout(50);
  assert.equal(await page.evaluate(onScreen), wanted);
}

async function tapped(page: Page, where: number, wanted: string): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  await page.touchscreen.tap(width * where, height / 2);
  await shows(page, wanted);
}

await test('on a phone, a tap shows the next or the last proof, one at a time', async (t) => {
  const browser = await demo(t);
  for (const width of [360, 430]) {
    const page = await openDemo(browser, width);
    assert.equal(await page.evaluate(onScreen), COPY);
    for (const wanted of ['Copying a link confirms the copy', 'The confirmation fits on a phone', FILTER, 'Choosing Green leaves only green chairs', 'Page /']) await tapped(page, NEXT, wanted);
    for (const wanted of ['Choosing Green leaves only green chairs', FILTER, 'The confirmation fits on a phone', 'Copying a link confirms the copy']) await tapped(page, BACK, wanted);
    const tooTall = await page.evaluate(() => [...document.querySelectorAll('.clips')].filter((proof) => proof.checkVisibility() && proof.scrollHeight > (proof.closest('.sheet')?.clientHeight ?? 0)).length);
    assert.equal(tooTall, 0);
    await page.close();
  }
});

await test('on a phone, the button next to a picture shows it on the whole screen, and a tap on the picture does not', async (t) => {
  const browser = await demo(t);
  const page = await openDemo(browser, 390);
  await tapped(page, NEXT, 'Copying a link confirms the copy');
  await page.locator('.clips:visible .enlarge').first().tap();
  await page.locator('#zoom[open]').waitFor();
  await page.locator('#zoom .close').tap();
  await page.locator('#zoom').waitFor({ state: 'hidden' });
  await page.waitForTimeout(SHRINK);
  await tapped(page, NEXT, 'The confirmation fits on a phone');
});

await test('tapping on quickly never presses Merge', async (t) => {
  const browser = await demo(t);
  const page = await openDemo(browser, 390);
  for (let i = 0; i < 12; i += 1) {
    await page.touchscreen.tap(320, 350);
    await page.waitForTimeout(60);
  }
  assert.equal(await page.locator('.card').count(), 4);
  assert.equal(await page.locator('#toast').isVisible(), false);
});

async function finish(page: Page): Promise<number> {
  return page.evaluate(() => {
    const running = document.getAnimations().filter((one) => one.playState === 'running' && one instanceof CSSAnimation && one.animationName === 'fill');
    for (const one of running) one.finish();
    return running.length;
  });
}

const running = (page: Page): Promise<unknown> => page.locator('.card[data-current] i[data-running="yes"]').waitFor({ state: 'attached', timeout: 5000 });

await test('a proof moves on by itself, stays while you hold it, and stops at the last one', async (t) => {
  const browser = await demo(t);
  const page = await openDemo(browser, 390);
  await running(page);
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 350 }] });
  await page.locator('.card[data-held]').waitFor();
  assert.equal(await finish(page), 0);
  await page.waitForTimeout(HOLD);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await page.evaluate(onScreen), COPY);
  assert.equal(await finish(page), 1);
  await shows(page, 'Copying a link confirms the copy');
  await running(page);
  assert.equal(await finish(page), 1);
  await shows(page, 'The confirmation fits on a phone');
  await page.waitForTimeout(HOLD);
  assert.equal(await finish(page), 0);
});

await test('pause sits next to the bars, only while something moves on by itself, and stops it everywhere', async (t) => {
  const page = await openDemo(await demo(t), 390);
  assert.equal(await page.locator('#bar button').count(), 0);
  await running(page);
  const pause = page.locator('.card[data-current] .steps').getByRole('button', { name: 'Pause' });
  await pause.tap();
  assert.equal(await pause.innerText(), 'Paused');
  assert.equal(await finish(page), 0);
  await tapped(page, NEXT, 'Copying a link confirms the copy');
  await running(page);
  assert.equal(await finish(page), 0);
  await pause.tap();
  assert.equal(await finish(page), 1);
  await shows(page, 'The confirmation fits on a phone');
  await pause.waitFor({ state: 'hidden' });
});

await test('the clips of the next proof are there before you tap', async (t) => {
  const browser = await demo(t);
  const page = await openDemo(browser, 390);
  await page.waitForLoadState('networkidle');
  assert.equal(await page.evaluate(onScreen), COPY);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.clips img')].filter(({ complete, naturalWidth }) => !complete || naturalWidth === 0).length), 0);
});

await test('the same text on several pages is shown once, and a tap on another page shows it there', async (t) => {
  const page = await openDemo(await demo(t), 390);
  for (const wanted of ['Copying a link confirms the copy', 'The confirmation fits on a phone', FILTER, 'Choosing Green leaves only green chairs', 'Page /']) await tapped(page, NEXT, wanted);
  await page.locator('.path:visible').tap();
  await shows(page, 'Page /sale');
  assert.deepEqual(await page.locator('.path:visible').allTextContents(), ['/']);
});

await test('with reduced motion, "Tap to play" opens the clip, and a tap next to it shows the next proof', async (t) => {
  const browser = await demo(t);
  const page = await openDemo(browser, 390);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.locator('.card').nth(3).waitFor();
  await tapped(page, NEXT, 'Copying a link confirms the copy');
  await page.locator('.play:visible').first().tap();
  await page.locator('#zoom[open]').waitFor();
  await page.locator('#zoom .close').tap();
  await page.locator('#zoom').waitFor({ state: 'hidden' });
  await tapped(page, NEXT, 'The confirmation fits on a phone');
});

await test('a page with close-ups keeps the text that changed one tap away', async (t) => {
  const page = await (await demo(t)).newPage();
  await page.goto(`http://127.0.0.1:${PORT}/`);
  const proof = page.locator('.page').first();
  await proof.waitFor();
  assert.equal(await proof.getByText('All colours').count(), 0);
  await proof.getByRole('button', { name: 'Show the text that changed' }).click();
  assert.equal(await proof.getByText('All colours').count(), 1);
});

await test('a line drags between before and after, without swiping the card or moving on', async (t) => {
  const page = await openDemo(await demo(t), 390);
  await tapped(page, NEXT, 'Copying a link confirms the copy');
  await running(page);
  const stage = page.locator('.compare:visible');
  assert.equal(await stage.getAttribute('data-side'), 'before');
  await page.locator('.compare[data-side="after"]:visible').waitFor({ timeout: 10_000 });
  const line = stage.getByRole('slider');
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLInputElement>('.compare input')].some((one) => one.checkVisibility() && one.value === '0'));
  const { x, y, width, height } = (await line.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const touch = await page.context().newCDPSession(page);
  const at = (part: number): { x: number; y: number }[] => [{ x: x + 22 + (width - 44) * part, y: y + height / 2 }];
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (const part of [0.2, 0.4, 0.6]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(part) });
  assert.equal(await page.locator('.card.dragging').count(), 0);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(Math.round(Number(await line.inputValue())), 60);
  assert.equal(await stage.getAttribute('data-side'), 'before');
  assert.equal(await finish(page), 0);
  await stage.getByRole('button', { name: 'After' }).tap();
  await page.locator('.compare[data-side="after"]:visible').waitFor();
  await shows(page, 'Copying a link confirms the copy');
});

await test('the first page shows the result when there is room, and never scrolls because of it', async (t) => {
  const browser = await demo(t);
  for (const { height, seen } of [{ height: 780, seen: true }, { height: 420, seen: false }]) {
    const page = await browser.newPage({ viewport: { width: 390, height }, isMobile: true, hasTouch: true });
    await page.goto(`http://127.0.0.1:${PORT}/`);
    const card = page.getByRole('article', { name: 'shop #128' });
    const result = card.locator('.result > *');
    await result.waitFor({ state: 'attached' });
    assert.equal(await result.getAttribute('aria-label'), 'After: Copying a link confirms the copy');
    assert.equal(await result.isVisible(), seen);
    for (let tall = 500; tall < 720; tall += 10) {
      await page.setViewportSize({ width: 390, height: tall });
      const [withIt, without] = await card.locator('.sheet').evaluate((sheet) => {
        const node = sheet.querySelector('.result');
        const before = sheet.scrollHeight;
        const parent = node?.parentElement;
        node?.remove();
        const after = sheet.scrollHeight;
        if (node) parent?.append(node);
        return [before, after];
      });
      assert.equal(withIt, without, `at ${tall} pixels`);
    }
    await page.close();
  }
});

const finger = (x: number): { x: number; y: number }[] => [{ x, y: 600 }];

await test('the next pull request waits under the one you swipe, and the last page says what you decided', async (t) => {
  const page = await openDemo(await demo(t), 390);
  await page.unrouteAll();
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: finger(100) });
  for (const x of [130, 180, 260]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: finger(x) });
  assert.match(await page.locator('.card.dragging .under').innerText(), /Filter chairs by colour/);
  assert.equal(await page.locator('.card.dragging').evaluate((card: HTMLElement) => {
    card.dataset['leaving'] = 'right';
    const next = card.querySelector('.under .sheet');
    const moved = next ? getComputedStyle(next).transform : 'missing';
    delete card.dataset['leaving'];
    return moved;
  }), 'none');
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await shows(page, FILTER);
  const end = page.locator('.finished', { hasText: '5 approved' });
  const merge = page.locator('.card[data-current]:not([data-leaving]) .action.primary');
  for (let i = 0; i < 8; i += 1) {
    await end.or(merge).first().waitFor();
    if (await end.isVisible()) break;
    await merge.tap();
    await page.locator('.card[data-leaving]').waitFor({ state: 'detached' });
  }
  assert.match(await end.innerText(), /That's everything\s+5 approved\./);
  await end.locator('.shelf .result > *').nth(2).waitFor();
});

await test('the eyes keep looking until every pull request has loaded', async (t) => {
  const page = await (await demo(t)).newPage({ viewport: { width: 390, height: 700 } });
  const { promise: arrived, resolve: arrive } = Promise.withResolvers<void>();
  await page.route(/\/api\/prs\/\d+/, async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.getByText('Looking for pull requests that are ready for you').waitFor();
  assert.doesNotMatch(await page.locator('#feed').innerText(), /\d/);
  const looking = (): Promise<number> => page.evaluate(() => document.querySelector('#feed')?.getAnimations({ subtree: true }).filter((one) => one.effect?.getTiming().iterations === Infinity).length ?? 0);
  assert.equal(await looking(), 1);
  arrive();
  await page.getByText(/^Looking for/).waitFor({ state: 'detached' });
  assert.equal(await looking(), 0);
});
