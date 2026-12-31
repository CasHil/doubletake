import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from 'playwright';
import { failsAt, LINE } from './progress.ts';
import { FPS, type Shot } from './screencast.ts';
import { takePicture } from '../browser/screenshot.ts';

type Tone = 'step' | 'aside' | 'holds' | 'fails';

interface Line {
  text: string;
  tone: Tone;
  at: number;
}

export interface Bar {
  width: number;
  gap: number;
  scale: number;
}

export interface Script {
  lines: Line[];
  steps: number;
}

export interface Captions extends Script {
  say: (text: string, tone: Tone) => void;
}

export interface Drawn extends Bar {
  shots: Shot[];
  full: string;
  scripts: Script[];
}

export const BAR_HEIGHT = 118;
const ENTER = 320;
const SAME = 0.02;
const FONT = fileURLToPath(import.meta.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'));

const MARKUP = `<style>
  body { margin: 0; height: 100vh; display: grid; grid-template-rows: 100%; overflow: hidden; background: #30363d; color: #fff; font: 500 22px/1.27 Inter, system-ui, sans-serif; letter-spacing: -.01em; -webkit-font-smoothing: antialiased }
  body > * { grid-row: 1; min-width: 0; min-height: 0; box-sizing: border-box }
  .side, .wash { background: #0d1117 }
  .wash { margin-bottom: ${LINE.room}px }
  .wash.holds { background: #166534 }
  .wash.fails { background: #a51a1a }
  .words { height: 66px; margin: 14px 20px; display: flex; align-items: center; gap: 16px }
  .words.shared { justify-content: center; font-size: 28px }
  .shared:not(:has(svg)) { text-align: center }
  p { margin: 0; overflow: hidden; overflow-wrap: anywhere; text-wrap: balance; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2 }
  .step p, .aside p { color: #b1bac4 }
  b { color: #fff; font-weight: 650 }
  .holds p { font-weight: 650 }
  .words.small { font-size: 18px; line-height: 1.2 }
  .small p { -webkit-line-clamp: 3 }
  .words.smaller { font-size: 14px; line-height: 1.17 }
  .smaller p { -webkit-line-clamp: 4 }
  svg { flex: none; width: 40px; height: 40px; margin-left: -6px; fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round }
  .holds.new path { stroke-dasharray: 1; stroke-dashoffset: calc(1 - var(--late)) }
  .wash.new, .words.new { opacity: var(--late) }
  .wash.old { opacity: calc(1 - var(--late)) }
  .words.old { opacity: calc(1 - var(--early)) }
  .parts { display: flex; gap: ${LINE.gap}px; height: 6px; margin: 103px ${LINE.margin}px 0 }
  .parts i { flex: 1; border-radius: 2px; background: #6e7681 }
  .parts .done { background: #fff }
  .stopped { --red: 1; --gone: 1 }
  .stopped.new { --red: var(--late); --gone: var(--early) }
  .parts :is(.failed, .skipped) { position: relative; background: none }
  .parts :is(.failed, .skipped)::before { content: ''; position: absolute; inset: 0; border-radius: 2px; opacity: calc(1 - var(--gone)) }
  .parts :is(.failed, .skipped)::after { content: ''; position: absolute; border-radius: 2px }
  .failed::before { background: #fff }
  .failed::after { inset: 0 min(22px, 100%) 0 0; background: color-mix(in srgb, #ff6b61 calc(100% * var(--red)), #fff) }
  .failed svg { position: absolute; right: 0; top: -6px; width: min(18px, 100%); height: 18px; margin: 0; stroke: #ff6b61; stroke-width: 4; opacity: var(--red) }
  .skipped::before, .skipped::after { background: #6e7681 }
  .skipped::after { inset: 2px 0 }
</style>`;

const SIGNS: Record<Tone, string> = { step: '', aside: '', holds: 'M5 12.5l4.5 4.5L19 7.5', fails: 'M7 7l10 10M17 7L7 17' };

export const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const emphasized = (text: string): string => text.split(/"([^"]*)"/).map((part, i) => (i % 2 ? `<b>“${escaped(part)}”</b>` : escaped(part))).join('');

const isVerdict = ({ tone }: Line): boolean => tone === 'holds' || tone === 'fails';

export function changeTogether(lines: Line[], others: Line[]): Line[] {
  return lines.map((line) => (isVerdict(line) ? { ...line, at: others.find(({ at }) => at >= line.at)?.at ?? line.at } : line));
}

interface Said {
  line: Line;
  place: string;
}

const SHARED = '1 / -1';

export function saidAt(scripts: Script[], at: number): Said[] {
  const said = scripts.flatMap(({ lines }, side) => {
    const line = lines.findLast((one) => one.at <= at + SAME) ?? lines[0];
    return line ? [{ line, place: String(side + 1) }] : [];
  });
  const [first, ...others] = said;
  const agree = first && others.length > 0 && others.every(({ line }) => line.text === first.line.text && line.tone === first.line.tone);
  return agree ? [{ line: first.line, place: SHARED }] : said;
}

const washHtml = ({ line, place }: Said, when: string): string => `<div class="wash ${line.tone} ${when}" style="grid-column: ${place}"></div>`;

const signOf = (tone: Tone): string => SIGNS[tone] && `<svg viewBox="0 0 24 24"><path pathLength="1" d="${SIGNS[tone]}"/></svg>`;

function wordsHtml({ line: { text, tone }, place }: Said, when: string): string {
  return `<div class="words ${tone} ${place === SHARED ? 'shared' : ''} ${when}" style="grid-column: ${place}">${signOf(tone)}<p>${emphasized(text)}</p></div>`;
}

function partsHtml({ lines, steps }: Script, isStopped: boolean): string {
  if (!isStopped) return '<i></i>'.repeat(steps);
  const done = Math.max(0, lines.filter(({ tone }) => tone === 'step').length - 1);
  return `${'<i class="done"></i>'.repeat(done)}<i class="failed">${signOf('fails')}</i>${'<i class="skipped"></i>'.repeat(steps - done - 1)}`;
}

const sidesHtml = (parts: string[]): string => parts.map((part, side) => `<div class="side" style="grid-column: ${side + 1}">${part}</div>`).join('');

const fullHtml = (scripts: Script[]): string => sidesHtml(scripts.map(({ steps }) => `<div class="parts">${'<i class="done"></i>'.repeat(steps)}</div>`));

const linesHtml = (scripts: Script[], at: number, earlier: number): string =>
  sidesHtml(scripts.map((script) => {
    const stopsAt = failsAt(script);
    const isStopped = stopsAt <= at + SAME;
    const look = isStopped ? `stopped ${stopsAt > earlier + SAME ? 'new' : ''}` : '';
    return `<div class="parts ${look}">${partsHtml(script, isStopped)}</div>`;
  }));

const isIn = (all: Said[], one: Said): boolean => all.some(({ line, place }) => place === one.place && line.text === one.line.text && line.tone === one.line.tone);
const isColoured = (all: Said[], one: Said): boolean => all.some(({ line, place }) => place === one.place && SIGNS[line.tone] === SIGNS[one.line.tone]);

function barHtml(scripts: Script[], at: number, earlier = -Infinity): string {
  const [before, now] = [Number.isFinite(earlier) ? saidAt(scripts, earlier) : [], saidAt(scripts, at)];
  return [
    linesHtml(scripts, at, earlier),
    ...now.map((one) => washHtml(one, isColoured(before, one) ? '' : 'new')),
    ...before.filter((one) => !isColoured(now, one)).map((one) => washHtml(one, 'old')),
    ...before.filter((one) => !isIn(now, one)).map((one) => wordsHtml(one, 'old')),
    ...now.map((one) => wordsHtml(one, isIn(before, one) ? '' : 'new')),
  ].join('');
}

function draw(html: string): void {
  document.body.innerHTML = html;
  for (const words of document.querySelectorAll('.words')) {
    const isCut = (): boolean => [words, ...words.querySelectorAll('p')].some((part) => part.scrollHeight > part.clientHeight + 1);
    for (const size of ['small', 'smaller']) if (isCut()) words.classList.add(size);
  }
}

function moveTo(part: number): void {
  document.body.style.setProperty('--early', String(Math.min(1, part * 2.5)));
  document.body.style.setProperty('--late', String(Math.max(0, part * 1.5 - 0.5)));
}

const timesIn = (scripts: Script[]): number[] =>
  scripts.flatMap(({ lines }) => lines.map(({ at }) => at)).toSorted((a, b) => a - b).filter((at, i, all) => i === 0 || at - (all[i - 1] ?? 0) > SAME);

export async function useInter(page: Page): Promise<void> {
  await page.evaluate(async (font) => {
    document.fonts.add(await new FontFace('Inter', `url(data:font/woff2;base64,${font})`, { weight: '100 900' }).load());
  }, await fs.readFile(FONT, 'base64'));
}

export async function drawCaptions(browser: Browser, scripts: Script[], bar: Bar, folder: string): Promise<Drawn> {
  const { width, gap, scale } = bar;
  const page = await browser.newPage({ viewport: { width: Math.ceil(scripts.length * width + (scripts.length - 1) * gap), height: BAR_HEIGHT }, deviceScaleFactor: scale });
  await page.setContent(`${MARKUP}<style>body { grid-template-columns: repeat(${scripts.length}, ${width}px); column-gap: ${gap}px }</style>`);
  await useInter(page);
  const shots: Shot[] = [];
  const times = timesIn(scripts);
  for (const [i, at] of times.entries()) {
    await page.evaluate(draw, barHtml(scripts, at, times[i - 1]));
    const steps = Math.ceil((ENTER * FPS) / 1000);
    for (let step = i === 0 ? steps : 0; step <= steps; step++) {
      await page.evaluate(moveTo, step / steps);
      const file = path.join(folder, `caption-${scripts.length}-${i}-${step}.png`);
      await takePicture(page, { path: file });
      shots.push({ file, at: at + (i === 0 ? 0 : step / FPS) });
    }
  }
  const full = path.join(folder, `line-${scripts.length}.png`);
  await page.evaluate(draw, fullHtml(scripts));
  await takePicture(page, { path: full });
  await page.close();
  return { ...bar, shots, full, scripts };
}

export function startCaptions(steps: number): Captions {
  const lines: Line[] = [];
  return { lines, steps, say: (text, tone) => { lines.push({ text, tone, at: Date.now() / 1000 }); } };
}
