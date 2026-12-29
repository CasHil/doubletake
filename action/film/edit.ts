import fs from 'node:fs/promises';
import path from 'node:path';
import type { Browser } from 'playwright';
import type { Both } from '../../format/results.ts';
import { withBrowser } from '../browser/launch.ts';
import { answersIn, type Filmed, type Played } from './answer.ts';
import { drawCaptions, type Script } from './captions.ts';
import { barOf, isEmpty, makeBoth, makeClip, sharedBarOf, type Footage } from './clip.ts';
import { closeUpOf, type Framing, type Spot } from './close-up.ts';
import { lineUp, type ClipTime, type Moment, type Side } from './line-up.ts';

export interface Reel extends Filmed {
  captions: Script;
  moments: Played[];
  held: boolean;
}

async function viewOf(reels: Reel[], { spots, whole }: Framing, window: Reel['window']): Promise<Spot> {
  const everything = { x: 0, y: 0, ...window };
  const failed = reels.filter(({ held }) => !held);
  if (whole) return everything;
  const close = closeUpOf(spots, everything);
  const empty = await Promise.all(failed.map(({ shots }) => isEmpty(shots.at(-1), close)));
  return empty.includes(true) ? everything : close;
}

function inClipTime<T extends { at: number }>(timed: T[], clipTime: ClipTime): T[] {
  return timed.map((one) => ({ ...one, at: clipTime(one.at) }));
}

const isVerdict = ({ tone }: Script['lines'][number]): boolean => tone === 'holds' || tone === 'fails';

export function sharedLines(before: Script['lines'], after: Script['lines']): { lines: Script['lines']; until: number } {
  const differs = before.findIndex((line, i) => isVerdict(line) || line.text !== after[i]?.text || line.tone !== after[i]?.tone);
  const count = differs === -1 ? before.length : differs;
  return { lines: before.slice(0, count), until: Math.min(before[count]?.at ?? Infinity, after[count]?.at ?? Infinity) };
}

export const afterAnswers = (lines: Script['lines'], played: Pick<Played, 'moment'>[], answered: Pick<Moment, 'end'>[]): Script['lines'] =>
  lines.map((line) => ({ ...line, at: answered.find(({ end }, n) => line.at >= (played[n]?.moment.end ?? end) && line.at < end)?.end ?? line.at }));

async function answeredIn(reel: Reel): Promise<{ reel: Reel; side: Side }> {
  const moments = await answersIn(reel, reel.moments);
  const lines = afterAnswers(reel.captions.lines, reel.moments, moments);
  const side = { first: lines[0]?.at ?? 0, moments, times: [...reel.shots, ...lines].map(({ at }) => at) };
  return { reel: { ...reel, captions: { ...reel.captions, lines } }, side };
}

async function inOneTime(filmed: Reel[]): Promise<Reel[]> {
  const answered = await Promise.all(filmed.map(answeredIn));
  const times = lineUp(answered.map(({ side }) => side));
  return answered.map(({ reel }, i) => {
    const clipTime = times[i] ?? ((at) => at);
    return { ...reel, shots: inClipTime(reel.shots, clipTime), captions: { ...reel.captions, lines: inClipTime(reel.captions.lines, clipTime) } };
  });
}

const verdictOf = (reels: Reel[]): number => Math.max(...reels.map(({ captions }) => captions.lines.at(-1)?.at ?? 0));

async function footageOf(browser: Browser, { shots, captions, folder, window }: Reel, { view, verdictAt }: Pick<Footage, 'view' | 'verdictAt'>): Promise<Footage> {
  return { shots, captions: await drawCaptions(browser, captions, barOf(view), folder), view, whole: window, verdictAt };
}

export async function editAlone(filmed: Reel, look: Framing, file: string): Promise<void> {
  const view = await viewOf([filmed], look, filmed.window);
  const [reel = filmed] = await inOneTime([filmed]);
  await makeClip(await withBrowser((browser) => footageOf(browser, reel, { view, verdictAt: verdictOf([reel]) })), file);
}

export async function editTogether(filmed: [Reel, Reel], look: Framing, files: Both): Promise<void> {
  const view = await viewOf(filmed, look, filmed[0].window);
  const [before = filmed[0], after = filmed[1]] = await inOneTime(filmed);
  const framed = { view, verdictAt: verdictOf([before, after]) };
  const { lines, until } = sharedLines(before.captions.lines, after.captions.lines);
  const folder = path.join(before.folder, 'shared');
  await fs.mkdir(folder);
  const { sides, captions } = await withBrowser(async (browser) => ({
    sides: [await footageOf(browser, before, framed), await footageOf(browser, after, framed)] satisfies [Footage, Footage],
    captions: await drawCaptions(browser, { ...before.captions, lines }, sharedBarOf(view), folder),
  }));
  await makeBoth(sides, captions.length > 0 ? { captions, until } : null, files);
}
