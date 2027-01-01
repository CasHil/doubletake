import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { setupStates, type StateFor } from '../action/app/setup.ts';
import { messageOf } from '../action/errors.ts';
import { answersIn, smallPictures } from '../action/film/answer.ts';
import type { Reel } from '../action/film/edit.ts';
import { lineUp, type Moment, type Pace } from '../action/film/line-up.ts';
import type { Shot } from '../action/film/screencast.ts';
import { filmTake } from '../action/film/take.ts';
import { checkBrowser } from '../keep/browser.ts';
import { encodeVideo, type Part } from './encode.ts';
import { windowOf } from './layout.ts';
import { runsIn, type Run } from './runs.ts';

const PACE: Pace = { toRead: 0.2, toLook: 1.5 };
const VISIBLE = 24;
const MUCH = 0.02;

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
  if (!encoders.includes('libx264')) throw new Error(`It needs an ffmpeg that can make H.264 video. On a Mac: brew install ffmpeg. On Ubuntu or Debian: sudo apt install ffmpeg.`);
}

async function checkAnswers(app: string): Promise<void> {
  await fetch(app, { method: 'HEAD' }).catch((error: unknown) => {
    throw new Error(`Nothing answers at ${app}. Is your app running there?`, { cause: error });
  });
}

interface Stage {
  origin: string;
  stateFor: StateFor;
  films: string;
  width: number;
}

async function filmRun({ criterion, titles }: Run, n: number, { origin, stateFor, films, width }: Stage): Promise<Reel> {
  const { take, reel } = await filmTake(criterion, { origin, storageState: await stateFor(criterion.options), desktop: windowOf(width), forDemo: true, folder: path.join(films, String(n)) });
  const parts = reel === null ? titles : titles.filter(({ step }) => step < reel.moments.length).slice(-1);
  if (take.held !== true || reel === null) throw new Error(`${parts.map(({ text }) => `"${text}"`).join(' or ')} stopped: ${take.error}\nNo video was made.`);
  return reel;
}

function moves(shots: Shot[], pictures: Awaited<ReturnType<typeof smallPictures>>, { start, end }: Moment): boolean {
  const [before, after] = [start, end].map((time) => pictures[shots.findLastIndex(({ at }) => at <= time)]);
  if (!before || !after) return false;
  return before.filter((shade, i) => Math.abs(shade - (after[i] ?? 0)) > VISIBLE).length > before.length * MUCH;
}

async function paced({ shots, moments: played, captions, ...reel }: Reel, { criterion: { steps }, titles }: Run): Promise<Part> {
  const answered = await answersIn({ ...reel, shots }, played);
  const pictures = await smallPictures(reel, 160, 90);
  const waits = (n: number): boolean => steps[n]?.verb === 'wait';
  const endsPart = (n: number): boolean => titles.some(({ step }) => step === n + 1 || n === steps.length - 1);
  const moments = answered.map((moment, n) => (endsPart(n) ? { ...moment, looks: true } : waits(n) || waits(n + 1) ? { ...moment, answer: null, looks: false } : { ...moment, looks: moment.looks && moves(shots, pictures, moment) }));
  const last = moments.findLast(({ looks }, n) => looks || !steps[n]?.verb.startsWith('see')) ?? moments[0];
  const times = [...shots, ...captions.lines].map(({ at }) => at);
  const [clipTime = (at: number): number => at] = lineUp([{ first: captions.lines[0]?.at ?? 0, moments, times }], PACE);
  return { titles: titles.map(({ text, step }) => ({ text, at: clipTime(moments[step]?.start ?? 0) })), folder: reel.folder, window: reel.window, shots: shots.map((shot) => ({ ...shot, at: clipTime(shot.at) })), endsAt: clipTime(last?.end ?? 0) };
}

export async function makeVideo({ body, app, setup, titles, width, out }: Wanted): Promise<{ seconds: number }> {
  const runs = runsIn(body);
  await checkFfmpeg();
  await checkBrowser();
  await checkAnswers(app);
  const films = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-video-'));
  try {
    const stage: Stage = { origin: app, stateFor: setupStates(setup, app), films, width };
    const parts: Part[] = [];
    for (const [n, run] of runs.entries()) parts.push(await paced(await filmRun(run, n, stage), titles ? run : { ...run, titles: [] }));
    const made = path.join(films, 'video.mp4');
    const seconds = await encodeVideo(parts, made, { titles }).catch((error: unknown) => {
      throw new Error(`ffmpeg couldn't make the video: ${messageOf(error)}`, { cause: error });
    });
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.copyFile(made, out);
    return { seconds };
  } finally {
    await fs.rm(films, { recursive: true, force: true });
  }
}
