import fs from 'node:fs/promises';
import path from 'node:path';
import { parseCriteria, type AppPage, type Criterion, type PageOptions } from '../format/criteria.ts';
import { FORMAT_VERSION, judge, results, type Both, type Results, type Take } from '../format/results.ts';
import { watchedIn } from '../format/watched.ts';
import type { StartApp } from './app/start.ts';
import { compareEnds, type End, type Ended } from './compare/end-pictures.ts';
import { CouldNotRun, firstLine } from './errors.ts';
import { newFraming, type Framing } from './film/close-up.ts';
import { editAlone, editTogether, type Reel } from './film/edit.ts';
import { comparePages, shootPages, type Shot } from './compare/pages.ts';
import { setupStates, type StateFor } from './app/setup.ts';
import { filmPlaces } from './film/places.ts';
import { DESKTOP, filmTake, notPlayed, type Filmed, type Size } from './film/take.ts';
import { removeFolder } from './remove.ts';

const EDITED_AT_ONCE = 2;

export interface Recording {
  body: string;
  sha: string;
  baseSha: string | null;
  preview: string | null;
  base: StartApp;
  pr: StartApp;
  setup: string | null;
  pages: AppPage[];
  out: string;
  desktop?: Size;
}

interface Numbered {
  n: number;
  criterion: Criterion;
}

interface Side {
  name: 'before' | 'after';
  start: StartApp;
  setup: string | null;
  pages: AppPage[];
  films: string;
  desktop: Size;
  looks: Map<number, Framing>;
}

interface Played {
  takes: Map<number, Take>;
  reels: Map<number, Reel>;
  ends: Map<number, End>;
  shots: Shot[];
}

const reasonOf = (error: unknown): string => (error instanceof CouldNotRun ? error.message : `Couldn't run: ${firstLine(error)}`);

type Stage = Omit<Played, 'shots'> & { origin: string; stateFor: StateFor };

async function playOn({ n, criterion }: Numbered, side: Side, { origin, stateFor, ends }: Stage): Promise<Filmed> {
  try {
    const storageState = await stateFor(criterion.options);
    return await filmTake(criterion, { origin, storageState, desktop: side.desktop, folder: path.join(side.films, `${n}-${side.name}`), look: side.looks.get(n) ?? newFraming(), atEnd: (end) => ends.set(n, end) });
  } catch (error) {
    return { take: notPlayed(reasonOf(error)), reel: null };
  }
}

async function playAll(list: Numbered[], side: Side, stage: Stage): Promise<void> {
  for (const numbered of list) {
    const { take, reel } = await playOn(numbered, side, stage);
    stage.takes.set(numbered.n, take);
    if (reel) stage.reels.set(numbered.n, reel);
    console.log(`${side.name} ${numbered.n}: ${take.held === true ? 'holds' : take.error}`);
  }
}

export async function playSide(side: Side, list: Numbered[]): Promise<Played> {
  const takes = new Map<number, Take>();
  const reels = new Map<number, Reel>();
  const ends = new Map<number, End>();
  let shots: Shot[] = [];
  if (list.length + side.pages.length === 0) return { takes, reels, ends, shots };
  try {
    const { origin, stop } = await side.start();
    const stateFor = setupStates(side.setup, origin);
    try {
      shots = await shootPages(side.pages, { origin, stateFor });
      await playAll(list, side, { origin, stateFor, takes, reels, ends });
    } finally {
      await stop();
    }
  } catch (error) {
    const reason = `${side.name === 'before' ? 'The base branch' : 'This branch'} couldn't run: ${reasonOf(error)}`;
    console.error(reason);
    for (const { n } of list) if (!takes.has(n)) takes.set(n, notPlayed(reason));
    shots = side.pages.map(() => ({ problem: reason }));
  }
  return { takes, reels, ends, shots };
}

function chosenOptions({ phone, dark, kept, locale }: PageOptions): Results['criteria'][number]['options'] {
  return { ...(phone ? { phone } : {}), ...(dark ? { dark } : {}), ...(kept ? { kept } : {}), ...(locale ? { locale } : {}) };
}

function resultOf({ n, criterion }: Numbered, { before, after, both, end }: Pick<Results['criteria'][number], 'before' | 'after' | 'both' | 'end'>): Results['criteria'][number] {
  const { title, path: page, options, steps } = criterion;
  return {
    n,
    title,
    path: page,
    options: chosenOptions(options),
    steps: steps.map((step) => step.source),
    before,
    after,
    both,
    end,
    ...judge(before, after, options.kept === true),
  };
}

async function editClips(n: number, look: Framing, { before, after, out }: Record<Side['name'], Played> & { out: string }): Promise<Both | null> {
  const filmed = [{ name: 'before', ...before }, { name: 'after', ...after }].flatMap(({ name, takes, reels }) => {
    const [take, reel] = [takes.get(n), reels.get(n)];
    return take && reel ? [{ take, takes, reel, clip: `${n}-${name}.webp` }] : [];
  });
  const [one, other] = filmed;
  try {
    if (one && other) {
      const both = { sideBySide: `${n}-side-by-side.webp`, stacked: `${n}-stacked.webp` };
      await editTogether([one.reel, other.reel], look, { sideBySide: path.join(out, both.sideBySide), stacked: path.join(out, both.stacked) });
      return both;
    }
    if (one) {
      await editAlone(one.reel, look, path.join(out, one.clip));
      one.takes.set(n, { ...one.take, clip: one.clip });
    }
  } catch (error) {
    for (const { takes } of filmed) takes.set(n, notPlayed(reasonOf(error)));
  }
  return null;
}

async function editAll(looks: Side['looks'], played: Record<Side['name'], Played> & { out: string }): Promise<Map<number, Both | null>> {
  const clips = new Map<number, Both | null>();
  const left = looks.entries();
  const editNext = async (): Promise<void> => {
    for (const [n, look] of left) clips.set(n, await editClips(n, look, played));
  };
  await Promise.all(Array.from({ length: EDITED_AT_ONCE }, editNext));
  return clips;
}

const endedOf = ({ takes, ends }: Played, n: number): Ended => ({ held: takes.get(n)?.held, end: ends.get(n) });

export async function record({ body, sha, baseSha, preview, base, pr, setup, pages, out, desktop = DESKTOP }: Recording): Promise<Results> {
  await fs.mkdir(out, { recursive: true });
  const { criteria, problems, none } = parseCriteria(body);
  const numbered = criteria.map((criterion, i) => ({ n: i + 1, criterion }));
  const playable = numbered.filter(({ criterion }) => criterion.error === null);
  const looks = new Map(playable.map(({ n }) => [n, newFraming()]));
  const films = await fs.mkdtemp(path.join(out, '.film-'));
  const shared = { setup, pages, films, desktop, looks };
  const afters = await playSide({ name: 'after', start: pr, ...shared }, playable);
  const befores = await playSide({ name: 'before', start: base, ...shared }, playable);
  const clips = await editAll(looks, { before: befores, after: afters, out });
  const judged = await Promise.all(numbered.map(async (one) => {
    const after = afters.takes.get(one.n) ?? (one.criterion.error === null ? null : notPlayed(one.criterion.error));
    const end = await compareEnds(one.n, { before: endedOf(befores, one.n), after: endedOf(afters, one.n) }, out);
    return resultOf(one, { before: befores.takes.get(one.n) ?? null, after, both: clips.get(one.n) ?? null, end });
  }));
  const compared = await comparePages(pages, { before: befores.shots, after: afters.shots }, out);
  const watched = watchedIn({ criteria: judged, pages: compared.map(({ page }) => page) });
  const shown = await filmPlaces(compared.map(({ page, film }) => ({ page, film: watched.has(page) ? null : film })), { out, folder: films });
  await removeFolder(films);
  const recorded = results.parse({
    version: FORMAT_VERSION,
    sha,
    baseSha,
    preview,
    problems,
    none,
    criteria: judged,
    pages: shown,
  } satisfies Results);
  await fs.writeFile(path.join(out, 'results.json'), `${JSON.stringify(recorded, null, 2)}\n`);
  return recorded;
}
