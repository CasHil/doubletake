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
  say: (text: string, tone: Tone) => void;
}

export const BAR_HEIGHT = 84;
const ENTER = 320;
const FONT = fileURLToPath(import.meta.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'));

const MARKUP = `<style>
  body { margin: 0; height: 100vh; position: relative; overflow: hidden; background: #0d1117; color: rgb(255 255 255 / .72); font: 500 25px/1.2 Inter, system-ui, sans-serif; letter-spacing: -.015em; -webkit-font-smoothing: antialiased }
  .wash { position: absolute; inset: 0 }
  .wash.holds { background: #166534 }
  .wash.fails { background: #b91c1c }
  .words { position: absolute; inset: 7px 64px 13px 14px; display: grid; align-content: center }
  p { margin: 0; overflow: hidden; overflow-wrap: anywhere; text-wrap: balance; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2 }
  b { color: #fff; font-weight: 650 }
  .holds p, .fails p { color: #fff }
  .holds p, .fails b { font-weight: 700 }
  .small p { font-size: 19px; line-height: 1.1; -webkit-line-clamp: 3 }
  .smaller p { font-size: 14px; line-height: 1.12; -webkit-line-clamp: 4 }
  svg { position: absolute; right: 10px; top: 12px; width: 48px; height: 48px; fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round }
  svg path { stroke-dasharray: 1; stroke-dashoffset: calc(1 - var(--late)); stroke-opacity: min(1, 9 * var(--late)) }
  .wash, .new p { opacity: var(--late) }
  .old p { opacity: calc(1 - var(--early)) }
  .parts { position: absolute; inset: auto 14px 7px; display: flex; gap: 3px; height: 5px }
  .parts i { flex: 1; border-radius: 2px; background: rgb(255 255 255 / .22) }
  .parts i.done { background: #fff }
  .parts i.next { background: rgb(255 255 255 / calc(.22 + .78 * var(--late))) }
</style>`;

const SIGNS: Record<Tone, string> = { step: '', aside: '', holds: 'M5 12.5l4.5 4.5L19 7.5', fails: 'M7 7l10 10M17 7L7 17' };

const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const emphasized = (text: string): string => text.split(/"([^"]*)"/).map((part, i) => (i % 2 ? `<b>“${escaped(part)}”</b>` : escaped(part))).join('');

const stepsUntil = (lines: Line[], line: Line): number => lines.slice(0, lines.indexOf(line) + 1).filter(({ tone }) => tone === 'step').length;

const wordsHtml = ({ text, tone }: Line, when: string): string => `<div class="words ${tone} ${when}"><p>${emphasized(text)}</p></div>`;

function partsHtml({ lines, steps }: Script, line: Line): string {
  const now = stepsUntil(lines, line);
  const next = line.tone === 'step' ? now : 0;
  return Array.from({ length: steps }, (_, n) => `<i class="${n < now ? 'done' : ''} ${n + 1 === next ? 'next' : ''}"></i>`).join('');
}

function barHtml(script: Script, line: Line): string {
  const past = script.lines[script.lines.indexOf(line) - 1];
  const words = `${past ? wordsHtml(past, 'old') : ''}${wordsHtml(line, 'new')}`;
  const sign = SIGNS[line.tone] && `<svg viewBox="0 0 24 24"><path pathLength="1" d="${SIGNS[line.tone]}"/></svg>`;
  return `<div class="wash ${line.tone}"></div>${words}${sign}<div class="parts">${partsHtml(script, line)}</div>`;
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
      await page.evaluate(moveTo, step / steps);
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
  return { lines, steps, say: (text, tone) => { lines.push({ text, tone, at: Date.now() / 1000 }); } };
}
