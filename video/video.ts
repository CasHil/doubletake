import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { withBrowser } from '../action/browser/launch.ts';
import { appAt } from '../action/app/start.ts';
import { setupStates, type StateFor } from '../action/app/setup.ts';
import { messageOf } from '../action/errors.ts';
import { answersIn, smallPictures } from '../action/film/answer.ts';
import type { Reel } from '../action/film/edit.ts';
import { lineUp, type Moment, type Pace } from '../action/film/line-up.ts';
import type { Shot } from '../action/film/screencast.ts';
import { filmTake } from '../action/film/take.ts';
import { PLAYWRIGHT_VERSION } from '../keep/browser.ts';
import { encodeVideo, type Part } from './encode.ts';
import { windowOf } from './layout.ts';
import { runsIn, type Run } from './runs.ts';

const PACE: Pace = { toRead: 0.2, toLook: 1.5 };
const SMALL = { width: 160, height: 90 };
const VISIBLE = 24;
const MUCH = 0.02;
const GET_FFMPEG = 'On a Mac: brew install ffmpeg. On Ubuntu or Debian: sudo apt install ffmpeg.';

export interface Wanted {
  body: string;
  app: string;
  setup: string | null;
  titles: boolean;
  width: number;
  out: string;
}

async function checkFfmpeg(): Promise<void> {
  const encoders = await promisify(execFile)('ffmpeg', ['-hide_banner', '-encoders']).then(({ stdout }) => stdout, () => '');
  if (!encoders.includes('libx264')) throw new Error(`It needs an ffmpeg that can make H.264 video. ${GET_FFMPEG}`);
}

async function checkBrowser(): Promise<void> {
  await withBrowser(() => Promise.resolve()).catch((error: unknown) => {
    throw new Error(`The browser didn't start. Install it with: npx playwright@${PLAYWRIGHT_VERSION} install chromium`, { cause: error });
  });
}

interface Stage {
  origin: string;
  stateFor: StateFor;
  films: string;
  width: number;
}

async function filmRun({ criterion, titles }: Run, n: number, { origin, stateFor, films, width }: Stage): Promise<Reel> {
  const storageState = await stateFor(criterion.options);
  const { take, reel } = await filmTake(criterion, { origin, storageState, desktop: windowOf(width), forDemo: true, folder: path.join(films, String(n)) });
  if (take.held !== true || reel === null) {
    const failing = take.held === false && reel !== null ? reel.moments.length - 1 : null;
    const part = failing === null ? null : titles.findLast(({ step }) => step <= failing);
    throw new Error(`${part ? `"${part.text}" stopped` : 'It stopped'}: ${take.error}\nNo video was made.`);
  }
  return reel;
}

type Small = Awaited<ReturnType<typeof smallPictures>>;

function moves(shots: Shot[], pictures: Small, { start, end }: Moment): boolean {
  const [before, after] = [start, end].map((time) => pictures[shots.findLastIndex(({ at }) => at <= time)]);
  if (!before || !after) return false;
  return before.filter((shade, i) => Math.abs(shade - (after[i] ?? 0)) > VISIBLE).length > before.length * MUCH;
}

async function paced({ shots, moments: played, captions, ...reel }: Reel, { criterion: { steps }, titles }: Run): Promise<Part> {
  const answered = await answersIn({ ...reel, shots }, played);
  const pictures = await smallPictures(reel, SMALL.width, SMALL.height);
  const waits = (n: number): boolean => steps[n]?.verb === 'wait';
  const moments = answered.map((moment, n) => (waits(n) || waits(n + 1) ? { ...moment, answer: null, looks: false } : { ...moment, looks: moment.looks && moves(shots, pictures, moment) }));
  const last = moments.findLast(({ looks }, n) => looks || !steps[n]?.verb.startsWith('see')) ?? moments[0];
  const times = [...shots, ...captions.lines].map(({ at }) => at);
  const [clipTime = (at: number): number => at] = lineUp([{ first: captions.lines[0]?.at ?? 0, moments, times }], PACE);
  const shown = titles.map(({ text, step }) => ({ text, at: clipTime(moments[step]?.start ?? 0) }));
  return { titles: shown, folder: reel.folder, window: reel.window, shots: shots.map((shot) => ({ ...shot, at: clipTime(shot.at) })), endsAt: clipTime(last?.end ?? 0) };
}

export async function makeVideo({ body, app, setup, titles, width, out }: Wanted): Promise<{ seconds: number }> {
  const runs = runsIn(body);
  await checkFfmpeg();
  await checkBrowser();
  const { origin } = await appAt(app, { path: runs[0]?.criterion.path ?? '/', loginAllowed: true, settings: false })();
  const films = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-video-'));
  try {
    const stage: Stage = { origin, stateFor: setupStates(setup, origin), films, width };
    const parts: Part[] = [];
    for (const [n, run] of runs.entries()) parts.push(await paced(await filmRun(run, n, stage), run));
    await fs.mkdir(path.dirname(out), { recursive: true });
    const seconds = await encodeVideo(parts, out, { titles }).catch((error: unknown) => {
      throw new Error(`ffmpeg couldn't make the video: ${messageOf(error)}`, { cause: error });
    });
    return { seconds };
  } finally {
    await fs.rm(films, { recursive: true, force: true });
  }
}
