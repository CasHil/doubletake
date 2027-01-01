import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { originOf } from '../keep/choice.ts';
import { makeVideo } from './video.ts';

export const VIDEO_USAGE = `Make a video of your app from written steps, for a presentation or a post.

  npx @cashil/doubletake video --body demo.md --app http://localhost:3000

  --body <file>       a file with the steps under "## Criteria"; each number is a part of the video
  --app <address>     where your app is running
  --setup <file>      the setup script, if your app has a login
  --width <pixels>    how wide the window on a computer is, by default 1400; a narrower one shows a small app larger
  --titles            show the title of each part above it
  --out <file>        the video; by default demo.mp4

The video is an MP4 of 1920 by 1080, without sound. When a step can't be done, it says which one and makes no video.`;

const text = { type: 'string' } as const;
const OPTIONS = { body: text, app: text, setup: text, out: text, width: text, titles: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } as const;

function widthFrom(width: string): number {
  if (!/^\d+$/.test(width) || Number(width) < 320 || Number(width) > 1920) throw new Error('--width needs a number of pixels from 320 to 1920.');
  return Number(width);
}

export async function videoCommand(args: string[]): Promise<void> {
  const { values: { body, app, setup, out = 'demo.mp4', titles = false, width = '1400', help } } = parseArgs({ args, options: OPTIONS });
  if (help) {
    console.log(VIDEO_USAGE);
    return;
  }
  if (body === undefined || app === undefined) throw new Error(`${body === undefined ? '--body' : '--app'} is missing.\n\n${VIDEO_USAGE}`);
  if (!out.endsWith('.mp4')) throw new Error('--out needs a name that ends in .mp4.');
  const { seconds } = await makeVideo({
    body: await fs.readFile(body, 'utf8'),
    app: originOf('--app', app),
    setup: setup === undefined ? null : path.resolve(setup),
    titles,
    width: widthFrom(width),
    out: path.resolve(out),
  });
  console.log(`Wrote ${out}, ${Math.round(seconds)} seconds.`);
}
