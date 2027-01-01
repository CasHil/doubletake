import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { appAt } from '../action/app/start.ts';
import { setupStates, type StateFor } from '../action/app/setup.ts';
import { messageOf } from '../action/errors.ts';
import { answersIn, smallPictures } from '../action/film/answer.ts';
import type { Reel } from '../action/film/edit.ts';
import { lineUp, type Moment, type Pace } from '../action/film/line-up.ts';
import type { Shot } from '../action/film/screencast.ts';
import { filmTake } from '../action/film/take.ts';
import { ALLOW_MORE, parseCriteria, type Criterion } from '../format/criteria.ts';
import { encodeVideo, type Part } from './encode.ts';
import { WINDOW } from './layout.ts';

const PACE: Pace = { toRead: 1, toLook: 1.5 };
const SMALL = { width: 160, height: 90 };
const VISIBLE = 24;
const MUCH = 0.02;
const GET_FFMPEG = 'On a Mac: brew install ffmpeg. On Ubuntu or Debian: sudo apt install ffmpeg.';

export interface Wanted {
  body: string;
  app: string;
  setup: string | null;
  titles: boolean;
  out: string;
}

function partsIn(body: string): Criterion[] {
  const { criteria, problems } = parseCriteria(`${ALLOW_MORE}\n${body}`);
  const unreadable = criteria.flatMap(({ error }, i) => (error === null ? [] : [`Part ${i + 1}: ${error}`]));
  if (problems.length + unreadable.length > 0) throw new Error([...problems, ...unreadable].join('\n'));
  if (criteria.length === 0) throw new Error('There is nothing to film: the "## Criteria" section has no steps.');
  return criteria;
}

async function checkFfmpeg(): Promise<void> {
  const encoders = await promisify(execFile)('ffmpeg', ['-hide_banner', '-encoders']).then(({ stdout }) => stdout, () => '');
  if (!encoders.includes('libx264')) throw new Error(`It needs an ffmpeg that can make H.264 video. ${GET_FFMPEG}`);
}

interface Stage {
  origin: string;
  stateFor: StateFor;
  films: string;
}

async function filmPart(criterion: Criterion, n: number, { origin, stateFor, films }: Stage): Promise<Reel> {
  const storageState = await stateFor(criterion.options);
  const { take, reel } = await filmTake(criterion, { origin, storageState, desktop: WINDOW, rings: false, folder: path.join(films, String(n)) });
  if (take.held !== true || reel === null) throw new Error(`Part ${n}, "${criterion.title}", stopped: ${take.error}\nNo video was made.`);
  return reel;
}

type Small = Awaited<ReturnType<typeof smallPictures>>;

function moves(shots: Shot[], pictures: Small, { start, end }: Moment): boolean {
  const [before, after] = [start, end].map((time) => pictures[shots.findLastIndex(({ at }) => at <= time)]);
  if (!before || !after) return false;
  return before.filter((shade, i) => Math.abs(shade - (after[i] ?? 0)) > VISIBLE).length > before.length * MUCH;
}

async function paced({ shots, moments: played, captions, ...reel }: Reel, { title, steps }: Criterion): Promise<Part> {
  const answered = await answersIn({ ...reel, shots }, played);
  const pictures = await smallPictures(reel, SMALL.width, SMALL.height);
  const moments = answered.map((moment) => ({ ...moment, looks: moment.looks && moves(shots, pictures, moment) }));
  const last = moments.findLast(({ looks }, n) => looks || !steps[n]?.verb.startsWith('see')) ?? moments[0];
  const times = [...shots, ...captions.lines].map(({ at }) => at);
  const [clipTime = (at: number): number => at] = lineUp([{ first: captions.lines[0]?.at ?? 0, moments, times }], PACE);
  return { title, folder: reel.folder, window: reel.window, shots: shots.map((shot) => ({ ...shot, at: clipTime(shot.at) })), endsAt: clipTime(last?.end ?? 0) };
}

export async function makeVideo({ body, app, setup, titles, out }: Wanted): Promise<{ seconds: number }> {
  const criteria = partsIn(body);
  await checkFfmpeg();
  const { origin } = await appAt(app, { path: '/', loginAllowed: true })();
  const films = await fs.mkdtemp(path.join(os.tmpdir(), 'doubletake-video-'));
  try {
    const stage: Stage = { origin, stateFor: setupStates(setup, origin), films };
    const parts: Part[] = [];
    for (const [i, criterion] of criteria.entries()) parts.push(await paced(await filmPart(criterion, i + 1, stage), criterion));
    await fs.mkdir(path.dirname(out), { recursive: true });
    const seconds = await encodeVideo(parts, out, { titles }).catch((error: unknown) => {
      throw new Error(`ffmpeg couldn't make the video: ${messageOf(error)}`, { cause: error });
    });
    return { seconds };
  } finally {
    await fs.rm(films, { recursive: true, force: true });
  }
}
