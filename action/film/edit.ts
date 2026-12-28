import { withBrowser } from '../browser/launch.ts';
import { drawCaptions, type Script } from './captions.ts';
import { barOf, isEmpty, makeClip } from './clip.ts';
import { closeUpOf, type Framing, type Spot } from './close-up.ts';
import { lineUp, type ClipTime, type Moment } from './line-up.ts';
import type { Shot } from './screencast.ts';

export interface Reel {
  folder: string;
  shots: Shot[];
  captions: Script;
  moments: Moment[];
  held: boolean;
  window: { width: number; height: number };
}

export interface Cut {
  reel: Reel;
  file: string;
}

async function viewOf(reels: Reel[], { spots, scrolled, whole }: Framing, window: Reel['window']): Promise<Spot> {
  const everything = { x: 0, y: 0, ...window };
  const failed = reels.filter(({ held }) => !held);
  if (whole || (failed.length > 0 && scrolled === null)) return everything;
  const close = closeUpOf(spots, everything);
  const empty = await Promise.all(failed.map(({ shots }) => isEmpty(shots.at(-1), close)));
  return empty.includes(true) ? everything : close;
}

function inClipTime<T extends { at: number }>(timed: T[], clipTime: ClipTime): T[] {
  return timed.map((one) => ({ ...one, at: clipTime(one.at) }));
}

export async function editTogether(cuts: Cut[], look: Framing): Promise<void> {
  const reels = cuts.map(({ reel }) => reel);
  const [first] = reels;
  if (!first) return;
  const view = await viewOf(reels, look, first.window);
  const times = lineUp(reels.map(({ shots, captions: { lines }, moments }) => ({ first: lines[0]?.at ?? 0, moments, times: [...shots, ...lines].map(({ at }) => at) })));
  const edited = cuts.map(({ reel, file }, i) => {
    const clipTime = times[i] ?? ((at) => at);
    return { file, folder: reel.folder, shots: inClipTime(reel.shots, clipTime), script: { ...reel.captions, lines: inClipTime(reel.captions.lines, clipTime) } };
  });
  const verdictAt = Math.max(...edited.map(({ script }) => script.lines.at(-1)?.at ?? 0));
  await withBrowser(async (browser) => {
    for (const { file, folder, shots, script } of edited) {
      const captions = await drawCaptions(browser, script, barOf(view), folder);
      await makeClip({ shots, captions, view, whole: first.window, verdictAt }, file);
    }
  });
}
