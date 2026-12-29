import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright';
import { FPS, type Shot } from './screencast.ts';
import { takePicture } from '../browser/screenshot.ts';

type Tone = 'step' | 'aside' | 'holds' | 'fails';

interface Line {
  text: string;
  tone: Tone;
  at: number;
  why?: string;
}

export interface Bar {
  width: number;
  scale: number;
}

export interface Script {
  lines: Line[];
  steps: number;
}

export interface Captions extends Script {
  say: (text: string, tone: Tone, why?: string) => void;
}

export const BAR_HEIGHT = 88;
const ENTER = 320;
const FONT = fileURLToPath(import.meta.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'));

const MARKUP = `<style>
  body { margin: 0; height: 100vh; position: relative; overflow: hidden; background: #0d1117; color: rgb(255 255 255 / .72); font: 500 17px/1.3 Inter, system-ui, sans-serif; letter-spacing: -.01em; -webkit-font-smoothing: antialiased }
  .wash { position: absolute; inset: 0 }
  .wash.holds { background: #166534 }
  .wash.fails { background: #b91c1c }
  .words { position: absolute; inset: 7px 56px 15px 16px; display: grid; align-content: start; row-gap: 1px }
  .words div { display: grid }
  p { grid-area: 1 / 1; margin: 0; overflow: hidden; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2 }
  b { color: #fff; font-weight: 650 }
  .count, .why { font-size: 13px }
  .count, .why { color: rgb(255 255 255 / .85) }
  .count { font-variant-numeric: tabular-nums }
  .holds .what { color: #fff }
  .fails .count.new, .holds .count.new { color: #fff; font-weight: 700 }
  .what { text-wrap: balance }
  .holds .what { font-weight: 600 }
  .tight { font-size: 14px }
  .tight .count, .tight .why { font-size: 12px }
  .tightest .fails .what { -webkit-line-clamp: 1 }
  .tightest .why { -webkit-line-clamp: 3 }
  svg { position: absolute; right: 16px; top: 22px; width: 28px; height: 28px; fill: none; stroke: #fff; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round }
  svg path { stroke-dasharray: 1; animation: sign 260ms 60ms ease-out both }
  .new { animation: appear ${ENTER}ms ease-out both }
  .old { animation: vanish 120ms ease-in both }
  .parts { position: absolute; inset: auto 16px 8px; display: flex; gap: 3px; height: 4px }
  .parts i { flex: 1; border-radius: 2px; background: rgb(255 255 255 / .22) }
  .parts i.done { background: #fff }
  .parts i.next { animation: fill ${ENTER}ms ease-out both }
  @keyframes appear { from, 35% { opacity: 0 } }
  @keyframes vanish { to { opacity: 0 } }
  @keyframes fill { from { background: rgb(255 255 255 / .22) } }
  @keyframes sign { from { stroke-dashoffset: 1 } to { stroke-dashoffset: 0 } }
</style>`;

const SIGNS: Record<Tone, string> = { step: '', aside: '', holds: 'M5 12.5l4.5 4.5L19 7.5', fails: 'M7 7l10 10M17 7L7 17' };

const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const emphasized = (text: string): string => text.split(/"([^"]*)"/).map((part, i) => (i % 2 ? `<b>“${escaped(part)}”</b>` : escaped(part))).join('');

interface Said {
  count: string;
  what: string;
  why: string;
}

function countOf(tone: Tone, now: number, steps: number): string {
  if (tone === 'holds') return steps === 1 ? 'The step works' : `All ${steps} steps work`;
  if (now === 0) return 'Before the first step';
  return `${tone === 'fails' ? 'Failed at step' : 'Step'} ${now} of ${steps}`;
}

const stepsUntil = (lines: Line[], line: Line): number => lines.slice(0, lines.indexOf(line) + 1).filter(({ tone }) => tone === 'step').length;

export function saidIn({ lines, steps }: Script, line: Line): Said {
  return { count: countOf(line.tone, stepsUntil(lines, line), steps), what: emphasized(line.text), why: emphasized(line.why ?? '') };
}

function rowHtml(name: keyof Said, now: Said, past: Said | null): string {
  if (!past || past[name] === now[name]) return `<div><p class="${name}">${now[name]}</p></div>`;
  return `<div><p class="${name} old">${past[name]}</p><p class="${name} new">${now[name]}</p></div>`;
}

function partsHtml({ lines, steps }: Script, line: Line): string {
  const now = stepsUntil(lines, line);
  const next = line.tone === 'step' ? now : 0;
  return Array.from({ length: steps }, (_, n) => `<i class="${n < now ? 'done' : ''} ${n + 1 === next ? 'next' : ''}"></i>`).join('');
}

function barHtml(script: Script, line: Line): string {
  const past = script.lines[script.lines.indexOf(line) - 1];
  const [now, before] = [saidIn(script, line), past ? saidIn(script, past) : null];
  const sign = SIGNS[line.tone] && `<svg class="new" viewBox="0 0 24 24"><path pathLength="1" d="${SIGNS[line.tone]}"/></svg>`;
  const rows = (['count', 'what', 'why'] as const).map((name) => rowHtml(name, now, before));
  return `<div class="wash new ${line.tone}"></div><div class="${line.tone}"><div class="words">${rows.join('')}</div></div>${sign}<div class="parts">${partsHtml(script, line)}</div>`;
}

function draw(html: string): void {
  document.body.innerHTML = html;
  const words = document.querySelector('.words');
  const isCut = (): boolean => words !== null && (words.scrollHeight > words.clientHeight + 1 || [...words.querySelectorAll('p')].some((row) => row.scrollHeight > row.clientHeight + 1));
  for (const size of ['', 'tight', 'tight tightest']) {
    document.body.className = size;
    if (!isCut()) return;
  }
}

function moveTo(ms: number): void {
  for (const moving of document.getAnimations()) {
    moving.pause();
    moving.currentTime = ms;
  }
}

export async function drawCaptions(browser: Browser, script: Script, { width, scale }: Bar, folder: string): Promise<Shot[]> {
  const page = await browser.newPage({ viewport: { width, height: BAR_HEIGHT }, deviceScaleFactor: scale });
  await page.setContent(MARKUP);
  await page.evaluate(async (font) => {
    document.fonts.add(await new FontFace('Inter', `url(data:font/woff2;base64,${font})`, { weight: '100 900' }).load());
  }, await fs.readFile(FONT, 'base64'));
  const shots: Shot[] = [];
  for (const [i, line] of script.lines.entries()) {
    await page.evaluate(draw, barHtml(script, line));
    const steps = Math.ceil((ENTER * FPS) / 1000);
    for (let step = i === 0 ? steps : 0; step <= steps; step++) {
      await page.evaluate(moveTo, (step * 1000) / FPS);
      const file = path.join(folder, `caption-${i}-${step}.png`);
      await takePicture(page, { path: file });
      shots.push({ file, at: line.at + (i === 0 ? 0 : step / FPS) });
    }
  }
  await page.close();
  return shots;
}

export function startCaptions(steps: number): Captions {
  const lines: Line[] = [];
  return { lines, steps, say: (text, tone, why) => { lines.push({ text, tone, at: Date.now() / 1000, ...(why ? { why } : {}) }); } };
}
