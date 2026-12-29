import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { withBrowser } from '../../action/browser/launch.ts';
import { changeTogether, drawCaptions, type Script } from '../../action/film/captions.ts';
import { barOf, makeBoth, type Footage } from '../../action/film/clip.ts';
import { SHARPNESS } from '../../action/film/screencast.ts';
import { spoken } from '../../action/film/take.ts';
import { parseCriteria, type Criterion } from '../../format/criteria.ts';
import { pagesWithoutBar, saveLastFrame } from './pictures.ts';
import { ROOT } from './stamps.ts';

interface App {
  name: string;
  oldBar: number;
  before: number[];
  after: number[];
  fails: string;
}

const FOOTAGE = 'd9ad3530243861823770f01e520b23906c1df2f7';
const BRANCH = 'refs/heads/demo-clips';
const { repository } = z.object({ repository: z.object({ url: z.string() }) }).parse(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')));
const PUBLIC = repository.url.replace(/^git\+/, '');
const SHOWN = 'shown';
const AT_ONCE = 3;
const TO_LOOK_AT = join(tmpdir(), 'doubletake-real-apps');
const PAGE = join(ROOT, 'docs/pages/demos.md');

const APPS: App[] = [
  { name: 'elk', oldBar: 170, before: [0, 4.72, 8.6, 9.8], after: [0, 4.72, 8.6, 11.8], fails: '"Your vote" isn\'t on the page' },
  { name: 'eshop', oldBar: 184, before: [0, 2.36], after: [0, 4.4, 7.6, 10.8], fails: 'Nothing on the page says "Search products".' },
  { name: 'umami', oldBar: 184, before: [0, 5.08, 7.84], after: [0, 5.08, 9.84, 13.04, 16.24], fails: 'Nothing on the page says "Show as table".' },
  { name: 'shadcn-svelte', oldBar: 184, before: [0, 5, 7.04], after: [0, 5, 9.04, 13.16, 16.36], fails: 'Nothing on the page says "Dark".' },
  { name: 'gitea', oldBar: 150, before: [0, 5, 6.2], after: [0, 5, 8.2], fails: '"Your repository will be available at" isn\'t on the page' },
  { name: 'healthchecks', oldBar: 184, before: [0, 4.12, 7.8, 11, 12.72], after: [0, 4.12, 7.8, 11, 14.76, 17.96, 21.16, 24.36], fails: 'Nothing on the page says "Clear Filters".' },
];

const git = (args: string[], options: { cwd?: string } = {}): Buffer => execFileSync('git', args, { cwd: ROOT, maxBuffer: Infinity, ...options });

function criterionOf(name: string): Criterion {
  const above = readFileSync(PAGE, 'utf8').split(`/${name}.webp"`)[0] ?? '';
  const [criterion] = parseCriteria(above.split('```md\n').at(-1)?.split('\n```')[0] ?? '').criteria;
  if (!criterion) throw new Error(`docs/pages/demos.md has no criterion above the clip of ${name}.`);
  return criterion;
}

function scriptOf({ steps, title }: Criterion, times: number[], fails: string | null): Script {
  const lines = times.slice(0, -1).map((at, i) => {
    const step = steps[i];
    if (!step) throw new Error(`"${title}" has no step ${i + 1}.`);
    return { text: spoken(step), tone: 'step' as const, at };
  });
  return { steps: steps.length, lines: [...lines, { text: fails ?? title, tone: fails === null ? 'holds' : 'fails', at: times.at(-1) ?? 0 }] };
}

type Both<T> = readonly [before: T, after: T];

function scriptsOf({ name, before, after, fails }: App): Both<Script> {
  const criterion = criterionOf(name);
  const [one, other] = [scriptOf(criterion, before, fails), scriptOf(criterion, after, null)];
  return [{ ...one, lines: changeTogether(one.lines, other.lines) }, { ...other, lines: changeTogether(other.lines, one.lines) }];
}

const sizeOf = (webp: Buffer): { width: number; height: number } => ({ width: webp.readUIntLE(24, 3) + 1, height: webp.readUIntLE(27, 3) + 1 });

async function drawBars(app: App, folder: string, out: string): Promise<void> {
  for (const place of ['0', '1', 'both']) mkdirSync(join(folder, place), { recursive: true });
  const old = git(['show', `${FOOTAGE}:line-up/${app.name}.webp`]);
  writeFileSync(join(folder, 'old.webp'), old);
  const shots = await pagesWithoutBar(join(folder, 'old.webp'), app.oldBar, folder);
  const { width, height } = sizeOf(old);
  const whole = { width: width / SHARPNESS, height: (height / 2 - app.oldBar) / SHARPNESS };
  const view = { x: 0, y: 0, ...whole };
  const scripts = scriptsOf(app);
  const verdictAt = Math.max(...scripts.map(({ lines }) => lines.at(-1)?.at ?? 0));
  const { sides, captions } = await withBrowser(async (browser) => {
    const side = async (n: 0 | 1): Promise<Footage> => ({ shots: shots[n], captions: await drawCaptions(browser, [scripts[n]], barOf(view), join(folder, String(n))), view, whole, verdictAt });
    return { sides: [await side(0), await side(1)] satisfies [Footage, Footage], captions: await drawCaptions(browser, [...scripts], barOf(view), join(folder, 'both')) };
  });
  const clip = join(out, `${app.name}.webp`);
  await makeBoth(sides, captions, { sideBySide: join(folder, 'side-by-side.webp'), stacked: clip });
  await saveLastFrame(clip, join(out, `${app.name}-still.webp`));
}

function showOnPage(out: string, commit: string): void {
  let page = readFileSync(PAGE, 'utf8');
  for (const { name, fails } of APPS) {
    const words = `${fails.replaceAll('"', '&quot;').replace(/\.$/, '')}.`;
    const { width, height } = sizeOf(readFileSync(join(out, `${name}.webp`)));
    page = page
      .replace(new RegExp(`[0-9a-f]{40}/[a-z-]+/${name}-still\\.webp"`), `${commit}/${SHOWN}/${name}-still.webp"`)
      .replace(new RegExp(`[0-9a-f]{40}/[a-z-]+/${name}\\.webp" width="\\d+" height="\\d+"`), `${commit}/${SHOWN}/${name}.webp" width="${width}" height="${height}"`)
      .replace(new RegExp(`(/${name}\\.webp" .*alt="Before: .* The clip ends on: ).*?( After: )`), (_, before: string, after: string) => `${before}${words}${after}`);
  }
  writeFileSync(PAGE, page);
}

export async function filmRealApps(folder: string): Promise<void> {
  git(['fetch', '--quiet', PUBLIC, BRANCH]);
  const checkout = join(folder, 'demo-clips');
  git(['worktree', 'add', '--quiet', '--detach', checkout, 'FETCH_HEAD']);
  try {
    const out = join(checkout, SHOWN);
    mkdirSync(out, { recursive: true });
    for (let i = 0; i < APPS.length; i += AT_ONCE) await Promise.all(APPS.slice(i, i + AT_ONCE).map((app) => drawBars(app, join(folder, app.name), out)));
    git(['add', SHOWN], { cwd: checkout });
    git(['commit', '--quiet', '--allow-empty', '--message', 'Draw the bars of today under the six app clips'], { cwd: checkout });
    const commit = git(['rev-parse', 'HEAD'], { cwd: checkout }).toString().trim();
    git(['update-ref', BRANCH, commit]);
    showOnPage(out, commit);
    cpSync(out, TO_LOOK_AT, { recursive: true });
    console.log(`The clips are in ${TO_LOOK_AT}. They are only on this computer, in branch demo-clips. When they look right: git push origin demo-clips`);
  } finally {
    git(['worktree', 'remove', '--force', checkout]);
  }
}
