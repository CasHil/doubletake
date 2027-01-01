import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Browser } from 'playwright';
import { withBrowser } from '../action/browser/launch.ts';
import { escaped, useInter } from '../action/film/captions.ts';
import { reelsOf } from '../action/film/clip.ts';
import { FPS, type Shot } from '../action/film/screencast.ts';
import { placeOf, TITLE_HEIGHT, VIDEO, type Place, type Size } from './layout.ts';

const OPENING = 0.8;
const ENDING = 0.6;
const LAST_ENDING = 1.5;
const DISSOLVE = 0.32;
const SHADE = 0.88;
const ROUNDED = { desktop: 20, phone: 40 };
const [DARK, LIGHT] = ['#0d1117', '#fff'];
const COLOURS = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];
const H264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', ...COLOURS, '-movflags', '+faststart'];

export interface Part {
  title: string;
  folder: string;
  shots: Shot[];
  endsAt: number;
  window: Size;
}

interface Frame {
  place: Place;
  file: string;
}

export interface Wanted {
  titles: boolean;
}

const run = promisify(execFile);

async function shadesAround({ shots }: Part): Promise<number[]> {
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', shots[0]?.file ?? '', '-vf', 'crop=2:2:0:ih-2,scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer' });
  return [...stdout].map((shade) => Math.round(shade < 128 ? 255 - (255 - shade) * SHADE : shade * SHADE));
}

async function drawFrame(browser: Browser, part: Part, { titles }: Wanted): Promise<Frame> {
  const place = placeOf(part.window, { titles });
  const shades = await shadesAround(part);
  const radius = part.window.height > part.window.width ? ROUNDED.phone : ROUNDED.desktop;
  const page = await browser.newPage({ viewport: VIDEO });
  await page.setContent(`<style>
    body { margin: 0; overflow: hidden }
    div { position: absolute; left: ${place.x}px; top: ${place.y}px; width: ${place.width}px; height: ${place.height}px; border-radius: ${radius}px; box-shadow: 0 0 0 ${VIDEO.width}px rgb(${shades.join(' ')}) }
    p { position: absolute; inset: 0 48px auto; margin: 0; overflow: hidden; color: ${Math.max(...shades) > 128 ? DARK : LIGHT}; font: 600 52px/${TITLE_HEIGHT}px Inter, sans-serif; letter-spacing: -.015em; text-align: center; text-overflow: ellipsis; white-space: nowrap; -webkit-font-smoothing: antialiased }
  </style><div></div>${titles ? `<p>${escaped(part.title)}</p>` : ''}`);
  await useInter(page);
  const file = path.join(part.folder, 'frame.png');
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
  return { place, file };
}

const inFrame = ({ x, y, width, height }: Place, n: number, frame: number): string =>
  `[${n}:v]scale=${width}:${height}:flags=lanczos,format=yuv444p,pad=${VIDEO.width}:${VIDEO.height}:${x}:${y}[app${n}];[app${n}][${frame}:v]overlay=0:0,setsar=1,settb=1/${FPS}[part${n}]`;

function joined(lengths: number[]): string {
  const [first = 0, ...others] = lengths;
  let shown = first;
  let last = '[part0]';
  const dissolves = others.map((length, i) => {
    const filter = `${last}[part${i + 1}]xfade=transition=fade:duration=${DISSOLVE}:offset=${(shown / FPS - DISSOLVE).toFixed(3)}[to${i + 1}]`;
    last = `[to${i + 1}]`;
    shown += length - DISSOLVE * FPS;
    return filter;
  });
  return [...dissolves, `${last}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[video]`].join(';');
}

const framesOf = ({ endsAt }: Part, n: number, parts: Part[]): number => Math.ceil((OPENING + endsAt + (n === parts.length - 1 ? LAST_ENDING : ENDING)) * FPS);

export async function encodeVideo(parts: Part[], file: string, wanted: Wanted): Promise<number> {
  const lengths = parts.map(framesOf);
  const films = await Promise.all(parts.map((part, n) => reelsOf([part.shots], { opening: OPENING, count: lengths[n] ?? 0 })));
  const frames = await withBrowser((browser) => Promise.all(parts.map((part) => drawFrame(browser, part, wanted))));
  const filters = frames.map(({ place }, n) => inFrame(place, n, parts.length + n));
  const inputs = [...films.flat(2), ...frames.flatMap((frame) => ['-i', frame.file])];
  await run('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', [...filters, joined(lengths)].join(';'), '-map', '[video]', ...H264, file]);
  return lengths.reduce((sum, length) => sum + length, 0) / FPS - DISSOLVE * (parts.length - 1);
}
