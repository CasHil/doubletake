import path from 'node:path';
import type { Browser } from 'playwright';

type Tone = 'step' | 'holds' | 'fails';

interface Line {
  text: string;
  tone: Tone;
  from: number;
}

export interface CaptionBar {
  height: number;
  captions: { picture: string; from: number; to: number }[];
}

export interface Captions {
  say: (text: string, tone: Tone) => void;
  draw: (browser: Browser, width: number, folder: string) => Promise<CaptionBar>;
}

const COLOURS: Record<Tone, string> = { step: '#111827', holds: '#166534', fails: '#b91c1c' };
const NARROW = 600;
const UNTIL_THE_END = 9999;
const MARKUP =
  '<style>body{margin:0;height:100vh;display:grid;align-items:center;color:#fff;font:600 var(--size)/1.3 system-ui,sans-serif}' +
  'p{margin:0;padding:0 1em;text-align:center;overflow:hidden;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}</style><p></p>';

async function drawLines(browser: Browser, lines: Line[], width: number, folder: string): Promise<CaptionBar> {
  const { height, size } = width < NARROW ? { height: 60, size: '16px' } : { height: 96, size: '30px' };
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(MARKUP);
  const captions: CaptionBar['captions'] = [];
  for (const [i, { text, tone, from }] of lines.entries()) {
    await page.evaluate(([words, colour, fontSize]) => {
      document.body.style.background = colour;
      document.body.style.setProperty('--size', fontSize);
      document.querySelector('p')?.replaceChildren(words);
    }, [text, COLOURS[tone], size] as const);
    const picture = path.join(folder, `caption-${i}.png`);
    await page.screenshot({ path: picture });
    captions.push({ picture, from, to: lines[i + 1]?.from ?? UNTIL_THE_END });
  }
  await page.close();
  return { height, captions };
}

export function startCaptions(startedAt: number): Captions {
  const lines: Line[] = [];
  return {
    say: (text, tone) => { lines.push({ text, tone, from: Math.max(0, (Date.now() - startedAt) / 1000) }); },
    draw: (browser, width, folder) => drawLines(browser, lines, width, folder),
  };
}
