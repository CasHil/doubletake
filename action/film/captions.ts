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

interface Script {
  lines: Line[];
  steps: number;
}

export interface Captions {
  say: (text: string, tone: Tone) => void;
  draw: (browser: Browser, bar: Bar, folder: string) => Promise<Shot[]>;
}

export const BAR_HEIGHT = 64;
const ENTER = 440;
const FONT = fileURLToPath(import.meta.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'));

const MARKUP = `<style>
  :root { --ease: cubic-bezier(.2,.7,.3,1) }
  body { margin: 0; height: 100vh; position: relative; overflow: hidden; background: #0d1117; color: #fff; font: 500 17px/1.35 Inter, system-ui, sans-serif; letter-spacing: -.01em; -webkit-font-smoothing: antialiased }
  .wash, .line { position: absolute; inset: 0 }
  .wash { animation: wash ${ENTER}ms var(--ease) both }
  .wash.holds { background: #166534 }
  .wash.fails { background: #b91c1c }
  .line { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 0 18px 3px }
  .line p { margin: 0; text-align: center; text-wrap: balance; overflow: hidden; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2 }
  .line.step p, .line.aside p { color: #9da7b3 }
  .line.long p { font-size: 13px; line-height: 1.3; -webkit-line-clamp: 3 }
  .line b { color: #fff; font-weight: 650 }
  .line.holds p, .line.fails p { font-weight: 600 }
  .now { animation: enter ${ENTER}ms var(--ease) both }
  .past { animation: leave 160ms ease-in both }
  svg { flex: none; width: 24px; height: 24px; fill: none; stroke: #fff; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round }
  svg path { stroke-dasharray: 1; animation: sign 260ms 160ms ease-out both }
  .parts { position: absolute; inset: auto 0 0; display: flex; gap: 3px; height: 3px }
  .parts i { flex: 1; background: rgb(255 255 255 / .18) }
  .parts i.done { background: rgb(255 255 255 / .85) }
  .parts i.new { background: linear-gradient(rgb(255 255 255 / .85) 0 0) no-repeat rgb(255 255 255 / .18); animation: fill ${ENTER}ms var(--ease) both }
  @keyframes wash { from { clip-path: circle(0) } to { clip-path: circle(75%) } }
  @keyframes enter { from { opacity: 0; transform: translateY(10px) } 30% { opacity: 0; transform: translateY(10px) } }
  @keyframes leave { to { opacity: 0; transform: translateY(-8px) } }
  @keyframes sign { from { stroke-dashoffset: 1 } to { stroke-dashoffset: 0 } }
  @keyframes fill { from { background-size: 0 100% } to { background-size: 100% 100% } }
</style>`;

const SIGNS: Record<Tone, string> = { step: '', aside: '', holds: 'M5 12.5l4.5 4.5L19 7.5', fails: 'M7 7l10 10M17 7L7 17' };

const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const partClass = (n: number, now: number): string => (n < now ? 'done' : ['new'][n - now] ?? '');

function lineHtml({ text, tone }: Line, when: string): string {
  const words = text.split(/"([^"]*)"/).map((part, i) => (i % 2 ? `<b>“${escaped(part)}”</b>` : escaped(part))).join('');
  const sign = SIGNS[tone] && `<svg viewBox="0 0 24 24"><path pathLength="1" d="${SIGNS[tone]}"/></svg>`;
  return `<div class="line ${tone} ${when}">${sign}<p>${words}</p></div>`;
}

function barHtml({ lines, steps }: Script, line: Line): string {
  const at = lines.indexOf(line);
  const now = lines.slice(0, at).filter(({ tone }) => tone !== 'aside').length;
  const past = lines.slice(0, at).slice(-1).map((earlier) => lineHtml(earlier, 'past'));
  const parts = Array.from({ length: line.tone === 'step' || line.tone === 'aside' ? steps : 0 }, (_, n) => `<i class="${line.tone === 'aside' && n >= now ? '' : partClass(n, now)}"></i>`);
  return `<div class="wash ${line.tone}"></div>${past.join('')}${lineHtml(line, 'now')}<div class="parts">${parts.join('')}</div>`;
}

function draw(html: string): void {
  document.body.innerHTML = html;
  for (const line of document.querySelectorAll('.line')) {
    const words = line.querySelector('p');
    line.classList.toggle('long', words !== null && words.scrollHeight > words.clientHeight + 1);
  }
}

function moveTo(ms: number): void {
  for (const moving of document.getAnimations()) {
    moving.pause();
    moving.currentTime = ms;
  }
}

async function drawLines(browser: Browser, script: Script, { width, scale }: Bar, folder: string): Promise<Shot[]> {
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
  return {
    say: (text, tone) => { lines.push({ text, tone, at: Date.now() / 1000 }); },
    draw: (browser, bar, folder) => drawLines(browser, { lines, steps }, bar, folder),
  };
}
