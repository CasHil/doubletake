import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { withBrowser } from '../../action/browser/launch.ts';
import { SHARP, SHARPNESS, startFilm, type Shot } from '../../action/film/screencast.ts';
import { startDemo } from '../../review/demo/main.ts';
import { ROOT } from './stamps.ts';
import { saveFrame } from './pictures.ts';

const FPS = 20;
const PORT = 4890;
const PHONE = { width: 390, height: 760 };
const NEXT = [330, 560] as const;
const PULL_REQUEST = 'Filter chairs by colour';
const LONGEST_WAIT = 10_000;
const BEFORE_IT_REPEATS = 1500;
const FINGER = `.finger { position: fixed; z-index: 9999; width: 44px; height: 44px; margin: -22px; border: 2px solid #ffffffcc; border-radius: 50%; background: #1f242855; box-shadow: 0 2px 10px #0004; pointer-events: none; opacity: 0; transform: scale(1.35); transition: opacity .16s, transform .16s }
.finger.on { opacity: 1; transform: scale(1) }`;

async function tap(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(([left, top]) => {
    const finger = document.querySelector<HTMLElement>('.finger') ?? document.body.appendChild(Object.assign(document.createElement('div'), { className: 'finger' }));
    finger.style.cssText = `left: ${left}px; top: ${top}px`;
    requestAnimationFrame(() => { finger.classList.add('on'); });
  }, [x, y] as const);
  await page.waitForTimeout(260);
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(140);
  await page.evaluate(() => { document.querySelector('.finger')?.classList.remove('on'); });
}

async function tapButton(page: Page, name: string): Promise<void> {
  for (const button of await page.getByRole('button', { name, exact: true }).all()) {
    const box = await button.boundingBox();
    if (box && box.x >= 0 && box.x + box.width <= PHONE.width && box.y >= 0 && box.y + box.height <= PHONE.height) return tap(page, box.x + box.width / 2, box.y + box.height / 2);
  }
  throw new Error(`No "${name}" button is in view.`);
}

function isSeen([title, wanted]: readonly [string, string]): boolean {
  const node = [...document.querySelectorAll('.card')].find(({ textContent }) => textContent.includes(title))?.querySelector(wanted);
  if (!node?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  const { left, right } = node.getBoundingClientRect();
  return left >= 0 && right <= innerWidth;
}

const untilSeen = (page: Page, card: string, selector: string): Promise<unknown> =>
  page.waitForFunction(isSeen, [card, selector] as const, { timeout: LONGEST_WAIT });

async function openPullRequest(page: Page): Promise<void> {
  await page.goto(`http://127.0.0.1:${PORT}/`);
  const card = page.locator('.card', { hasText: PULL_REQUEST });
  await card.waitFor();
  await page.addLocatorHandler(page.getByText('Not now'), (button) => button.click());
  await card.evaluate((node) => { node.scrollIntoView({ block: 'start', behavior: 'instant' }); });
  await page.waitForTimeout(1500);
  await page.addStyleTag({ content: FINGER });
}

async function mergeIt(page: Page): Promise<{ proven: number }> {
  await page.waitForTimeout(2200);
  await tap(page, ...NEXT);
  await untilSeen(page, PULL_REQUEST, '.criterion.clips');
  const proofLasts = await page.locator('.card', { hasText: PULL_REQUEST }).locator('.steps [data-running]').evaluate((mark) => parseFloat(getComputedStyle(mark).getPropertyValue('--time')));
  await page.waitForTimeout(proofLasts - BEFORE_IT_REPEATS);
  const proven = Date.now() / 1000;
  await tap(page, ...NEXT);
  await untilSeen(page, PULL_REQUEST, '.criterion.page');
  await page.waitForTimeout(1200);
  await tapButton(page, 'Merge');
  await page.waitForTimeout(3400);
  return { proven };
}

async function drawEdges(folder: string): Promise<Record<'mask' | 'edge', string>> {
  const draw = (name: string, rect: string): Promise<string> => withBrowser(async (browser) => {
    const page = await browser.newPage({ viewport: PHONE, deviceScaleFactor: SHARPNESS });
    await page.setContent(`<style>body { margin: 0; background: transparent }</style><svg width="${PHONE.width}" height="${PHONE.height}">${rect}</svg>`);
    const file = join(folder, `${name}.png`);
    await page.screenshot({ path: file, omitBackground: true });
    return file;
  });
  const { width, height } = PHONE;
  return {
    mask: await draw('mask', `<rect width="${width}" height="${height}" rx="22" fill="#fff"/>`),
    edge: await draw('edge', `<rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="21.5" fill="none" stroke="#8c959f"/>`),
  };
}

async function encode(shots: Shot[], folder: string, clip: string): Promise<void> {
  const list = join(folder, 'list.txt');
  writeFileSync(list, ['ffconcat version 1.0', ...shots.map(({ file, at }, i) => `file '${file}'\nduration ${((shots[i + 1]?.at ?? at + 0.04) - at).toFixed(4)}`)].join('\n'));
  const { mask, edge } = await drawEdges(folder);
  const inputs = ['-f', 'concat', '-safe', '0', '-i', list, '-loop', '1', '-i', mask, '-loop', '1', '-i', edge];
  const filter = `[0]fps=${FPS},format=rgb24[film];[1]alphaextract[mask];[film][mask]alphamerge=shortest=1[cut];[cut][2]overlay=shortest=1,format=yuva420p`;
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', filter, '-c:v', 'libwebp_anim', '-quality', '90', '-compression_level', '5', '-loop', '0', clip]);
}

export async function filmReviewApp(folder: string): Promise<void> {
  const server = await startDemo(PORT);
  try {
    const { shots, proven } = await withBrowser(async (browser) => {
      const page = await browser.newPage({ viewport: PHONE, deviceScaleFactor: SHARPNESS, hasTouch: true, isMobile: true, bypassCSP: true });
      await openPullRequest(page);
      const film = await startFilm(page, folder, PHONE);
      const { proven: at } = await mergeIt(page);
      await film.stop();
      return { shots: film.shots, proven: at };
    }, [...SHARP, '--run-all-compositor-stages-before-draw']);
    const clip = join(ROOT, 'docs/images/review-phone.webp');
    await encode(shots, folder, clip);
    await saveFrame(clip, join(ROOT, 'docs/images/review-phone-still.webp'), proven - (shots[0]?.at ?? proven));
  } finally {
    server.close();
  }
}
