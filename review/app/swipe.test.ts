import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import { startDemo } from '../demo/main.ts';
import { card as cardSchema } from '../shared/card.ts';
import { DOUBLE_TAP_MS, UNDO_MS } from './decide.ts';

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
  await page.locator('.card').nth(4).waitFor();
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
  for (const width of [320, 360, 430]) {
    const page = await openDemo(browser, width);
    assert.equal(await page.evaluate(onScreen), COPY);
    for (const wanted of ['Copying a link confirms the copy', 'The confirmation fits on a phone', FILTER, 'Choosing Green leaves only green chairs', 'Page /']) await tapped(page, NEXT, wanted);
    for (const wanted of ['Choosing Green leaves only green chairs', FILTER, 'The confirmation fits on a phone', 'Copying a link confirms the copy']) await tapped(page, BACK, wanted);
    const tooTall = await page.evaluate(() => [...document.querySelectorAll('.clips')].filter((proof) => proof.checkVisibility() && proof.scrollHeight > (proof.closest('.sheet')?.clientHeight ?? 0)).length);
    assert.equal(tooTall, 0);
    await page.close();
  }
});

await test('a quick tap on a phone that is busy still shows the next proof', async (t) => {
  const page = await openDemo(await demo(t), 360);
  await page.evaluate((busy) => {
    addEventListener('pointerdown', () => {
      const until = performance.now() + busy;
      while (performance.now() < until);
    }, { capture: true, once: true });
  }, HOLD);
  await tapped(page, NEXT, 'Copying a link confirms the copy');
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
  assert.equal(await page.locator('.card').count(), 5);
  assert.equal(await page.locator('#toast').isVisible(), false);
});

await test('a double tap on Merge leaves the next pull request alone, and a later tap merges it', async (t) => {
  const browser = await demo(t);
  for (const gap of [80, 450, 700]) {
    const page = await openDemo(browser, 390);
    const { x, y, width, height } = (await page.locator('.card .primary').first().boundingBox()) ?? assert.fail('no button');
    const tap = (): Promise<void> => page.touchscreen.tap(x + width / 2, y + height / 2);
    await tap();
    await page.waitForTimeout(gap);
    await tap();
    await page.waitForTimeout(DOUBLE_TAP_MS);
    assert.equal(await page.locator('.card').count(), 4, `${gap} ms`);
    await tap();
    await page.waitForTimeout(DOUBLE_TAP_MS);
    assert.equal(await page.locator('.card').count(), 3, `${gap} ms`);
    await page.close();
  }
});

await test('the Undo of a merge stays while an earlier merge reports back, and stops only its own merge', async (t) => {
  const page = await openDemo(await demo(t), 390);
  const sent: string[] = [];
  await page.route('**/api/prs/*', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    sent.push(route.request().url().replace(/.*prs./, ''));
    return route.fulfill({ json: { ok: false, message: 'No luck.' } });
  });
  const bar = (): Promise<string[]> => page.locator('#toast p:visible').allInnerTexts().then((all) => all.map((text) => text.replaceAll(/\s+/g, ' ')));
  const merge = async (): Promise<void> => {
    await page.locator('.card .primary').first().tap();
    await page.waitForTimeout(UNDO_MS / 3);
  };
  await merge();
  const first = (await bar()).at(-1);
  await merge();
  const second = (await bar()).at(-1);
  assert.ok(first && second && first !== second);
  await page.locator('#toast p', { hasText: 'No luck.' }).waitFor();
  assert.deepEqual(await bar(), ['No luck.', second]);
  await page.locator('#toast .undo').tap();
  assert.deepEqual(await bar(), ['No luck.']);
  await page.waitForTimeout(UNDO_MS);
  assert.equal(sent.length, 1);
  assert.ok(first.includes(sent[0] ?? 'nothing'), `${first} ${sent[0]}`);
  assert.equal(await page.locator('.card').count(), 5);
});

await test('sending back a pull request that is just being merged is not possible', async (t) => {
  const page = await openDemo(await demo(t), 390);
  const back = await page.locator('.card .action').first().boundingBox();
  const merge = await page.locator('.card .primary').first().boundingBox();
  assert.ok(back && merge);
  await page.touchscreen.tap(merge.x + merge.width / 2, merge.y + merge.height / 2);
  await page.touchscreen.tap(back.x + back.width / 2, back.y + back.height / 2);
  assert.equal(await page.locator('#send-back[open]').count(), 0);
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
  assert.equal(await page.locator('#bar button:visible').count(), 0);
  await running(page);
  const pause = page.locator('.card[data-current] .steps .pause');
  const named = (name: string): Promise<number> => page.locator('.card[data-current] .steps').getByRole('button', { name, exact: true }).count();
  const bars = (): Promise<unknown> => page.locator('.card[data-current] .steps i').last().boundingBox();
  const room = await bars();
  assert.deepEqual([await named('Pause'), await named('Play')], [1, 0]);
  await pause.tap();
  assert.deepEqual([await named('Pause'), await named('Play'), await bars()], [0, 1, room]);
  assert.equal(await finish(page), 0);
  await tapped(page, NEXT, 'Copying a link confirms the copy');
  await running(page);
  assert.equal(await finish(page), 0);
  await pause.tap();
  assert.equal(await finish(page), 1);
  await shows(page, 'The confirmation fits on a phone');
  assert.equal(await finish(page), 0);
  await pause.waitFor();
});

const picturesIn = (page: Page, place: string): Promise<string[]> =>
  page.evaluate((within) => [...document.querySelectorAll<HTMLCanvasElement>(`${within} canvas[data-moves]`)].filter((canvas) => canvas.checkVisibility()).map((canvas) => canvas.toDataURL()), place);

async function keepsMoving(page: Page, place: string): Promise<void> {
  const first = await picturesIn(page, place);
  await page.waitForFunction(([within, before]) => [...document.querySelectorAll<HTMLCanvasElement>(`${within} canvas[data-moves]`)].some((canvas, i) => canvas.checkVisibility() && canvas.toDataURL() !== before[i]), [place, first] as const);
}

async function standsStill(page: Page, place: string): Promise<string[]> {
  const first = await picturesIn(page, place);
  assert.equal(first.length, 2);
  await page.waitForTimeout(2 * HOLD);
  assert.deepEqual(await picturesIn(page, place), first);
  return first;
}

await test('pause freezes the clip where it is, the whole screen shows that same picture, and it goes on from there', async (t) => {
  const page = await openDemo(await demo(t), 390);
  await tapped(page, NEXT, 'Copying a link confirms the copy');
  await page.locator('.clips:visible canvas').first().waitFor();
  await keepsMoving(page, '.clips');
  await page.locator('.card[data-current] .steps .pause').tap();
  const frozen = await standsStill(page, '.clips');
  await page.locator('.clips:visible .enlarge').first().tap();
  await page.locator('#zoom[open] canvas').first().waitFor();
  assert.deepEqual(await standsStill(page, '#zoom'), frozen);
  assert.equal(await page.locator('.card[data-current] i[data-running="yes"]').count(), 1);
  await page.locator('#zoom .pause').tap();
  await keepsMoving(page, '#zoom');
});

await test('on a computer, pause is at the top', async (t) => {
  const page = await (await demo(t)).newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.locator('.clips canvas').first().waitFor();
  await page.locator('#bar .pause').click();
  await standsStill(page, '.card:first-child');
});

await test('a clip that plays shows the side that fails under Before, not under After', async (t) => {
  const page = await openDemo(await demo(t), 390);
  await tapped(page, NEXT, 'Copying a link confirms the copy');
  const red = await page.waitForFunction(() => {
    const turned = [...document.querySelectorAll<HTMLCanvasElement>('.clips canvas.half')].filter((canvas) => {
      const [r = 0, g = 0] = canvas.getContext('2d')?.getImageData(10, Math.round(canvas.height * 0.85), 1, 1).data ?? [];
      return canvas.checkVisibility() && r > 130 && g < 60;
    });
    return turned.length > 0 && turned.map((canvas) => canvas.dataset['side']);
  });
  assert.deepEqual(await red.jsonValue(), ['before']);
});

async function withoutDecoder(page: Page): Promise<void> {
  await page.addInitScript(() => { Reflect.deleteProperty(window, 'ImageDecoder'); });
  await page.reload();
  await page.locator('.card').nth(4).waitFor();
}

await test('a browser that cannot pick a moment from a clip shows its first picture while paused', async (t) => {
  const page = await openDemo(await demo(t), 390);
  await withoutDecoder(page);
  await tapped(page, NEXT, 'Copying a link confirms the copy');
  const sources = (kind: string): Promise<unknown> => page.waitForFunction((start) => {
    const shown = [...document.querySelectorAll<HTMLImageElement>('.clips .half')].filter((image) => image.checkVisibility());
    return shown.length === 2 && shown.every(({ src }) => src.startsWith(start));
  }, kind);
  await sources('blob:');
  const pause = page.locator('.card[data-current] .steps .pause');
  await pause.tap();
  await sources('data:');
  await pause.tap();
  await sources('blob:');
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

await test('a page whose change a clip already shows is no proof of its own, and stays one tap away', async (t) => {
  const page = await (await demo(t)).newPage({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true });
  await page.route(/\/api\/prs\/131\b/, async (route) => {
    const response = await route.fetch();
    const text = (await response.text()).replaceAll(/(?<start>"look":"different".*?"watchedIn":)null/g, '$<start>1');
    await route.fulfill({ response, body: text });
  });
  await page.goto(`http://127.0.0.1:${PORT}/#acme/shop/131`);
  const card = page.locator('.card', { hasText: 'Filter chairs by colour' });
  const clips = card.locator('.clips');
  await clips.waitFor({ state: 'attached' });
  assert.equal(await card.locator('.page').count(), 0);
  await tapped(page, NEXT, 'Choosing Green leaves only green chairs');
  await clips.getByText('Same change on 2 pages').tap();
  assert.deepEqual([await clips.locator('.page h3').textContent(), await clips.locator('.takes.both').count()], ['Page /', 1]);
  await page.setViewportSize({ width: 360, height: 420 });
  const hidden = await clips.evaluate((opened) => [...opened.querySelectorAll('button')].filter((one) => one.getBoundingClientRect().bottom > opened.getBoundingClientRect().bottom).map(({ textContent }) => textContent));
  assert.deepEqual(hidden, []);
  await clips.getByText('Back to the clip').tap();
  assert.deepEqual([await clips.locator('.page').count(), await clips.locator('.takes.both').count()], [0, 1]);
});

await test('a changed place plays before above after, and stays a pair of pictures without a clip or with reduced motion', async (t) => {
  const browser = await demo(t);
  const page = await openDemo(browser, 390);
  const changed = page.locator('.card', { hasText: 'Filter chairs by colour' }).locator('.page').first();
  const onlyTakes = async (kind: string): Promise<void> => {
    await changed.locator(`.takes.${kind}`).waitFor({ state: 'attached' });
    assert.equal(await changed.locator('.takes').count(), 1);
  };
  await onlyTakes('both');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await onlyTakes('close-up');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route(/\/api\/prs\/131\b/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replaceAll(/"clip":"[^"]*home-spot\.webp[^"]*"/g, '"clip":null') });
  });
  await page.reload();
  await onlyTakes('close-up');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

await test('with reduced motion, "Tap to play" opens the clip, and a tap next to it shows the next proof', async (t) => {
  const browser = await demo(t);
  const page = await openDemo(browser, 390);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.locator('.card').nth(4).waitFor();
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

function halvesIn(place: string): { moves: boolean; src: string | null; at: string; stretch: number; left: number; top: number }[] {
  return [...document.querySelectorAll<HTMLImageElement | HTMLCanvasElement>(`${place} .half`)].filter((image) => image.checkVisibility()).map((image) => {
    const { width, height, left, top } = image.getBoundingClientRect();
    const shape = image instanceof HTMLCanvasElement ? image.width / image.height : (2 * image.naturalWidth) / image.naturalHeight;
    return { moves: image instanceof HTMLCanvasElement, src: image.getAttribute('src'), at: getComputedStyle(image).objectPosition, stretch: Math.abs(width / height - shape), left, top };
  });
}

const keepsHalvesApart = (decodes: boolean) => async (t: TestContext): Promise<void> => {
  const page = await openDemo(await demo(t), 390);
  if (!decodes) await withoutDecoder(page);
  const apart = async (place: string): Promise<number[]> => {
    await page.waitForTimeout(SHRINK);
    const [first, second, ...more] = await page.evaluate(halvesIn, place);
    assert.ok(first && second && more.length === 0);
    assert.deepEqual([first.moves, second.moves], [decodes, decodes]);
    if (!decodes) assert.deepEqual([first.at, second.at, second.src], ['50% 0%', '50% 100%', first.src]);
    assert.ok(Math.max(first.stretch, second.stretch) < 0.02);
    return [second.left - first.left, second.top - first.top].map(Math.sign);
  };
  await tapped(page, NEXT, 'Copying a link confirms the copy');
  assert.deepEqual(await apart('.clips'), [0, 1]);
  await tapped(page, NEXT, 'The confirmation fits on a phone');
  assert.deepEqual(await apart('.clips'), [1, 0]);
  await page.locator('.clips:visible .enlarge').first().tap();
  await page.locator('#zoom[open]').waitFor();
  assert.deepEqual(await apart('.zoom-view'), [0, 0]);
};

await test('before and after are the two halves of one clip, both in view, and one at a time on the whole screen', keepsHalvesApart(true));
await test('the two halves look the same in a browser that cannot pick a moment from a clip', keepsHalvesApart(false));

const separate = (card: string): string => card.replaceAll(/"clip":null(.*?"both":)("[^"]+")/g, (_all, between: string, clip: string) => `"clip":${clip}${between.replace('"clip":null', `"clip":${clip}`)}null`);

await test('two separate clips of a phone page stay level on a narrow phone, with each name on one line', async (t) => {
  const browser = await demo(t);
  for (const width of [320, 360]) {
    const page = await openDemo(browser, width);
    await page.route(/\/api\/prs\/128\b/, async (route) => route.fulfill({ contentType: 'application/json', body: separate(await (await route.fetch()).text()) }));
    await page.reload();
    await page.locator('.card').nth(4).waitFor();
    for (const wanted of ['Copying a link confirms the copy', 'The confirmation fits on a phone']) await tapped(page, NEXT, wanted);
    assert.equal(await page.locator('.clips:visible .frame :is(img, canvas):not(.half)').count(), 2);
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.clips .frame img')].filter((image) => image.checkVisibility()).every(({ complete, naturalWidth }) => complete && naturalWidth > 0));
    const [before, after] = await page.locator('.clips:visible figcaption').evaluateAll((all) => all.map((caption) => ({ height: caption.clientHeight, name: caption.querySelector('b')?.clientHeight ?? caption.clientHeight })));
    assert.deepEqual(before, after, `at ${width} pixels`);
    const cut = await page.locator('.clips:visible .outcome').evaluateAll((all) => all.filter((outcome) => outcome.scrollWidth > outcome.clientWidth).map((outcome) => outcome.textContent));
    assert.deepEqual(cut, [], `at ${width} pixels`);
  }
});

await test('clips shrink to the room that is left without losing their shape, so they never cover their own buttons', async (t) => {
  const page = await openDemo(await demo(t), 640);
  await tapped(page, NEXT, 'Copying a link confirms the copy');
  for (const height of [700, 560, 480]) {
    await page.setViewportSize({ width: 640, height });
    await page.waitForTimeout(SHRINK);
    const parts = ['.before figcaption', '.before .half', '.after figcaption', '.after .half'];
    const boxes = await Promise.all([...parts, ''].map((part) => page.locator(`.clips:visible ${part}`.trim()).first().boundingBox()));
    const edges = boxes.flatMap((box, i) => (!box ? [] : i < parts.length ? [box.y, box.y + box.height] : [box.y + box.height]));
    assert.equal(edges.length, 9);
    assert.ok(edges.every((edge, i) => edge >= (edges[i - 1] ?? edge) - 1), `something covers something else at ${height} pixels: ${edges.join(', ')}`);
    for (const { stretch } of await page.evaluate(halvesIn, '.clips')) assert.ok(stretch < 0.02, `another shape at ${height} pixels`);
  }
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

const showOnlyAfter = (pictures: Element[]): boolean[] => pictures.map((picture) => {
  for (const one of document.querySelectorAll<HTMLElement>('.result')) one.style.cssText = 'rotate: none; animation: none;';
  const [seen, clip] = [picture, picture.querySelector('img') ?? picture].map((node) => node.getBoundingClientRect());
  return seen !== undefined && clip !== undefined && Math.abs(clip.top + clip.height / 2 - seen.top) < 2 && clip.bottom > seen.bottom - 2 && clip.width > seen.width - 2;
});

const finger = (x: number): { x: number; y: number }[] => [{ x, y: 600 }];

await test('the next pull request waits under the one you swipe, and the last page says what you decided', async (t) => {
  const page = await openDemo(await demo(t), 390);
  await page.unrouteAll();
  const refused = page.waitForResponse((response) => response.status() === 500);
  await page.route(/\/copy\.webp(\?|$)/, (route) => (route.request().resourceType() === 'fetch' ? route.fulfill({ status: 500 }) : route.continue()));
  await page.evaluate(() => Reflect.deleteProperty(window, 'ImageDecoder'));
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
  const end = page.locator('.finished', { hasText: '5 approved, 1 picked' });
  const versions = page.locator('.card:first-child .cell').first();
  const merge = page.locator('.card[data-current]:not([data-leaving]) .action.primary');
  for (let i = 0; i < 8; i += 1) {
    await end.or(merge).or(versions).first().waitFor();
    if (await end.isVisible()) break;
    if (await versions.isVisible()) {
      await versions.tap();
      await page.getByRole('button', { name: 'Keep it' }).tap();
      continue;
    }
    await merge.tap();
    await page.locator('.card[data-leaving]').waitFor({ state: 'detached' });
    await page.waitForTimeout(DOUBLE_TAP_MS);
  }
  assert.match(await end.innerText(), /That's everything\s+5 approved, 1 picked\./);
  await end.locator('.shelf .result > *').nth(2).waitFor();
  await refused;
  assert.deepEqual(await end.locator('.lower-half').evaluateAll(showOnlyAfter), [true, true, true]);
});

async function openWaiting(browser: Browser, reducedMotion: 'reduce' | 'no-preference' = 'no-preference'): Promise<{ page: Page; arrive: () => void }> {
  const page = await browser.newPage({ viewport: { width: 390, height: 700 }, reducedMotion });
  const { promise: arrived, resolve: arrive } = Promise.withResolvers<void>();
  await page.route(/\/api\/prs\/\d+/, async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.getByText('Looking for pull requests that are ready for you').waitFor();
  return { page, arrive };
}

const drawing = (page: Page): Promise<string> => page.locator('.crowd').evaluate((node) => (node instanceof HTMLCanvasElement ? node.toDataURL() : ''));

await test('a crowd of eyes moves until the first pull request is there', async (t) => {
  const { page, arrive } = await openWaiting(await demo(t));
  assert.doesNotMatch(await page.locator('#feed').innerText(), /\d/);
  await page.waitForTimeout(1000);
  const before = await drawing(page);
  await page.waitForTimeout(200);
  assert.notEqual(await drawing(page), before);
  assert.equal(await page.locator('#feed .eyes').isVisible(), false);
  arrive();
  await page.locator('.card').first().waitFor();
  await page.locator('.crowd').waitFor({ state: 'detached' });
  await page.getByText(/^Looking for/).waitFor({ state: 'detached' });
});

await test('with nothing to review, the crowd ends as the one pair of eyes on that page', async (t) => {
  const page = await (await demo(t)).newPage({ viewport: { width: 390, height: 700 } });
  const { promise: arrived, resolve: arrive } = Promise.withResolvers<void>();
  await page.route(/\/api\/prs$/, async (route) => {
    const response = await route.fetch();
    const list: unknown = await response.json();
    await arrived;
    await route.fulfill({ response, json: Object.assign({}, list, { prs: [] }) });
  });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.locator('.crowd').waitFor();
  arrive();
  await page.locator('.finished').waitFor();
  assert.equal(await page.locator('.finished > .eyes').isVisible(), false);
  await page.locator('.crowd').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.finished > .eyes').isVisible(), true);
  assert.equal(await page.getByText('Nothing to review').isVisible(), true);
});

await test('the crowd leaves when the pull requests cannot be loaded', async (t) => {
  const page = await (await demo(t)).newPage({ viewport: { width: 390, height: 700 } });
  await page.route(/\/api\/prs$/, async (route) => {
    await page.locator('.crowd').waitFor();
    await route.abort();
  });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.getByText("Couldn't load the pull requests").waitFor();
  await page.locator('.crowd').waitFor({ state: 'detached' });
});

await test('someone who asked for less motion sees the still icon while loading', async (t) => {
  const { page, arrive } = await openWaiting(await demo(t), 'reduce');
  assert.equal(await page.locator('.crowd').count(), 0);
  assert.equal(await page.locator('#feed .eyes').isVisible(), true);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  arrive();
  await page.locator('.card').first().waitFor();
});

async function openVersions(browser: Browser, size = { width: 390, height: 700 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`http://127.0.0.1:${PORT}/#acme/shop/138`);
  await page.locator('.cells').waitFor();
  return page;
}

await test('a link opens the app on the versions, all in view at once on a phone and a computer', async (t) => {
  const browser = await demo(t);
  for (const size of [{ width: 320, height: 560 }, { width: 390, height: 700 }, { width: 1200, height: 800 }]) {
    const page = await openVersions(browser, size);
    assert.deepEqual(await page.locator('.cell b').allInnerTexts(), ['Now', 'A', 'B', 'C']);
    for (const cell of await page.locator('.cell').all()) {
      const { x, y, width, height } = (await cell.boundingBox()) ?? assert.fail('no version');
      assert.ok(x >= 0 && y >= 0 && x + width <= size.width && y + height <= size.height, `${size.width} wide: ${JSON.stringify({ x, y, width, height })}`);
    }
    await page.close();
  }
});

await test('a link to something that is not waiting for you says so', async (t) => {
  const page = await (await demo(t)).newPage();
  await page.goto(`http://127.0.0.1:${PORT}/#acme/shop/99`);
  await page.locator('#toast', { hasText: "acme/shop/99 isn't waiting for you." }).waitFor();
});

await test('a link to something that did not load keeps waiting for it, and "Try again" opens it', async (t) => {
  const page = await (await demo(t)).newPage({ viewport: { width: 390, height: 700 } });
  let broken = true;
  await page.route(/\/api\/prs\/138\b/, (route) => (broken ? route.abort() : route.continue()));
  await page.goto(`http://127.0.0.1:${PORT}/#acme/shop/138`);
  await page.getByText('1 did not load').waitFor();
  assert.equal(await page.locator('#toast', { hasText: "isn't waiting for you" }).count(), 0);
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.locator('.cells').waitFor();
  const { y } = (await page.locator('.cells').boundingBox()) ?? assert.fail('no versions');
  assert.ok(y > 0 && y < 700, `the versions are at ${y}`);
});

await test('one tap picks a version, Back shows them all again, and only the button below sends it', async (t) => {
  const page = await openVersions(await demo(t));
  const sent: string[] = [];
  page.on('request', (request) => { if (request.method() === 'POST') sent.push(request.postData() ?? ''); });
  await page.getByRole('button', { name: 'C: Tap a number' }).click();
  await page.getByRole('heading', { name: 'You picked C' }).waitFor();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'B: Count up' }).click();
  const remark = page.getByLabel('Anything to change?');
  await remark.pressSequentially('Just keep the big price from C.');
  for (const key of ['j', 'k']) await remark.dispatchEvent('keydown', { key });
  await page.waitForTimeout(SHRINK);
  const { y } = (await remark.boundingBox()) ?? assert.fail('no remark');
  assert.ok(y > 0 && y < 700, `typing moved the remark to ${y}`);
  assert.deepEqual(sent, []);
  const build = page.getByRole('button', { name: 'Build B' });
  await build.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.locator('#toast', { hasText: 'Picked B. It comes back here once it is built.' }).waitFor();
  assert.equal(sent.length, 1);
  assert.match(sent[0] ?? '', /"action":"pick".*"letter":"B","remark":"Just keep the big price from C\."/);
  await page.locator('.card .choice').waitFor({ state: 'detached' });
});

await test('a remark stays while you type it, until there are other versions to pick from', async (t) => {
  const page = await openVersions(await demo(t));
  const asked: string[] = [];
  let change: object = { title: 'Another title' };
  await page.route(/\/api\/prs\/138\b/, async (route) => {
    asked.push(route.request().method());
    if (route.request().method() === 'POST') return route.fulfill({ json: { ok: false, stale: true, message: 'Not any more.' } });
    const response = await route.fetch();
    return route.fulfill({ response, json: { ...cardSchema.parse(await response.json()), ...change } });
  });
  await page.getByRole('button', { name: 'B: Count up' }).click();
  const remark = page.getByLabel('Anything to change?');
  await remark.fill('Bigger.');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(SHRINK);
  assert.deepEqual(asked, []);
  const refresh = async (): Promise<void> => {
    const loaded = page.waitForResponse((response) => response.url().includes('/api/prs/138') && response.request().method() === 'GET');
    await page.getByRole('button', { name: 'Build B' }).click();
    await loaded;
  };
  await refresh();
  await page.waitForTimeout(SHRINK);
  assert.equal(await remark.inputValue(), 'Bigger.');
  change = { sha: 'f'.repeat(40) };
  await refresh();
  await page.getByRole('heading', { name: 'Which one do you want?' }).waitFor();
});
