import path from 'node:path';
import type { Browser } from 'playwright';
import type { Shot } from './film.ts';

type Tone = 'step' | 'holds' | 'fails';

interface Line {
  text: string;
  tone: Tone;
  at: number;
}

export interface Bar {
  width: number;
  scale: number;
}

export interface Captions {
  say: (text: string, tone: Tone) => void;
  draw: (browser: Browser, bar: Bar, folder: string) => Promise<Shot[]>;
}

const COLOURS: Record<Tone, string> = { step: '#111827', holds: '#166534', fails: '#b91c1c' };
export const BAR_HEIGHT = 60;
const MARKUP =
  '<style>body{margin:0;height:100vh;display:grid;align-items:center;color:#fff;font:600 16px/1.3 system-ui,sans-serif}' +
  'p{margin:0;padding:0 1em;text-align:center;overflow:hidden;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}</style><p></p>';

async function drawLines(browser: Browser, lines: Line[], { width, scale }: Bar, folder: string): Promise<Shot[]> {
  const page = await browser.newPage({ viewport: { width, height: BAR_HEIGHT }, deviceScaleFactor: scale });
  await page.setContent(MARKUP);
  const shots: Shot[] = [];
  for (const [i, { text, tone, at }] of lines.entries()) {
    await page.evaluate(([words, colour]) => {
      document.body.style.background = colour;
      document.querySelector('p')?.replaceChildren(words);
    }, [text, COLOURS[tone]] as const);
    const file = path.join(folder, `caption-${i}.png`);
    await page.screenshot({ path: file });
    shots.push({ file, at });
  }
  await page.close();
  return shots;
}

export function startCaptions(): Captions {
  const lines: Line[] = [];
  return {
    say: (text, tone) => { lines.push({ text, tone, at: Date.now() / 1000 }); },
    draw: (browser, bar, folder) => drawLines(browser, lines, bar, folder),
  };
}
