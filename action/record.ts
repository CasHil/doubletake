import fs from 'node:fs/promises';
import path from 'node:path';
import { parseCriteria, type AppPage, type Criterion, type PageOptions } from '../format/criteria.ts';
import { FORMAT_VERSION, judge, results, type Results, type Take } from '../format/results.ts';
import type { StartApp } from './app/start.ts';
import { compareEnds, type End, type Ended } from './compare/end-pictures.ts';
import { CouldNotRun, firstLine } from './errors.ts';
import { newFraming, type Framing } from './film/close-up.ts';
import { comparePages, shootPages, type Shot } from './compare/pages.ts';
import { setupStates, type StateFor } from './app/setup.ts';
import { notPlayed, recordTake } from './film/take.ts';

interface Recording {
  body: string;
  sha: string;
  baseSha: string | null;
  preview: string | null;
  base: StartApp;
  pr: StartApp;
  setup: string | null;
  pages: AppPage[];
  out: string;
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
  out: string;
  looks: Map<number, Framing>;
}

interface Played {
  takes: Map<number, Take>;
  ends: Map<number, End>;
  shots: Shot[];
}

const reasonOf = (error: unknown): string => (error instanceof CouldNotRun ? error.message : `Couldn't run: ${firstLine(error)}`);

type Stage = Pick<Played, 'takes' | 'ends'> & { origin: string; stateFor: StateFor };

async function playOn({ n, criterion }: Numbered, side: Side, { origin, stateFor, ends }: Stage): Promise<Take> {
  try {
    const storageState = await stateFor(criterion.options);
    return await recordTake(criterion, { origin, storageState, clip: path.join(side.out, `${n}-${side.name}.webp`), look: side.looks.get(n) ?? newFraming(), atEnd: (end) => ends.set(n, end) });
  } catch (error) {
    return notPlayed(reasonOf(error));
  }
}

async function playAll(list: Numbered[], side: Side, stage: Stage): Promise<void> {
  for (const numbered of list) {
    const take = await playOn(numbered, side, stage);
    stage.takes.set(numbered.n, take);
    console.log(`${side.name} ${numbered.n}: ${take.held === true ? 'holds' : take.error}`);
  }
}

async function playSide(side: Side, list: Numbered[]): Promise<Played> {
  const takes = new Map<number, Take>();
  const ends = new Map<number, End>();
  let shots: Shot[] = [];
  if (list.length + side.pages.length === 0) return { takes, ends, shots };
  try {
    const { origin, stop } = await side.start();
    const stateFor = setupStates(side.setup, origin);
    try {
      shots = await shootPages(side.pages, { origin, stateFor });
      await playAll(list, side, { origin, stateFor, takes, ends });
    } finally {
      await stop();
    }
  } catch (error) {
    const reason = `${side.name === 'before' ? 'The base branch' : 'This branch'} couldn't run: ${reasonOf(error)}`;
    console.error(reason);
    for (const { n } of list) if (!takes.has(n)) takes.set(n, notPlayed(reason));
    shots = side.pages.map(() => ({ problem: reason }));
  }
  return { takes, ends, shots };
}

function chosenOptions({ phone, dark, kept, locale }: PageOptions): Results['criteria'][number]['options'] {
  return { ...(phone ? { phone } : {}), ...(dark ? { dark } : {}), ...(kept ? { kept } : {}), ...(locale ? { locale } : {}) };
}

function resultOf({ n, criterion }: Numbered, { before, after, end }: Pick<Results['criteria'][number], 'before' | 'after' | 'end'>): Results['criteria'][number] {
  const { title, path: page, options, steps } = criterion;
  return {
    n,
    title,
    path: page,
    options: chosenOptions(options),
    steps: steps.map((step) => step.source),
    before,
    after,
    end,
    ...judge(before, after, options.kept === true),
  };
}

const endedOf = ({ takes, ends }: Played, n: number): Ended => ({ held: takes.get(n)?.held, end: ends.get(n) });

export async function record({ body, sha, baseSha, preview, base, pr, setup, pages, out }: Recording): Promise<Results> {
  await fs.mkdir(out, { recursive: true });
  const { criteria, problems, none } = parseCriteria(body);
  const numbered = criteria.map((criterion, i) => ({ n: i + 1, criterion }));
  const playable = numbered.filter(({ criterion }) => criterion.error === null);
  const shared = { setup, pages, out, looks: new Map(playable.map(({ n }) => [n, newFraming()])) };
  const afters = await playSide({ name: 'after', start: pr, ...shared }, playable);
  const befores = await playSide({ name: 'before', start: base, ...shared }, playable);
  const recorded = results.parse({
    version: FORMAT_VERSION,
    sha,
    baseSha,
    preview,
    problems,
    none,
    criteria: await Promise.all(numbered.map(async (one) => {
      const after = afters.takes.get(one.n) ?? (one.criterion.error === null ? null : notPlayed(one.criterion.error));
      const end = await compareEnds(one.n, { before: endedOf(befores, one.n), after: endedOf(afters, one.n) }, out);
      return resultOf(one, { before: befores.takes.get(one.n) ?? null, after, end });
    })),
    pages: await comparePages(pages, { before: befores.shots, after: afters.shots }, out),
  } satisfies Results);
  await fs.writeFile(path.join(out, 'results.json'), `${JSON.stringify(recorded, null, 2)}\n`);
  return recorded;
}
