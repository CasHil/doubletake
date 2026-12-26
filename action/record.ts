import fs from 'node:fs/promises';
import path from 'node:path';
import { parseCriteria, type AppPage, type Criterion, type PageOptions } from '../format/criteria.ts';
import { FORMAT_VERSION, judge, results, type Results, type Take } from '../format/results.ts';
import type { StartApp } from './apps.ts';
import { CouldNotRun, firstLine } from './errors.ts';
import { newLook, type Look } from './focus.ts';
import { comparePages, shootPages, type Shot } from './pages.ts';
import { setupStates, type StateFor } from './setup.ts';
import { notPlayed, recordTake } from './take.ts';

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
  looks: Map<number, Look>;
}

interface Played {
  takes: Map<number, Take>;
  shots: Shot[];
}

const reasonOf = (error: unknown): string => (error instanceof CouldNotRun ? error.message : `Couldn't run: ${firstLine(error)}`);

async function playOn({ n, criterion }: Numbered, side: Side, { origin, stateFor }: { origin: string; stateFor: StateFor }): Promise<Take> {
  try {
    const storageState = await stateFor(criterion.options);
    return await recordTake(criterion, { origin, storageState, clip: path.join(side.out, `${n}-${side.name}.webp`), look: side.looks.get(n) ?? newLook() });
  } catch (error) {
    return notPlayed(reasonOf(error));
  }
}

async function playAll(list: Numbered[], side: Side, { origin, stateFor, takes }: { origin: string; stateFor: StateFor; takes: Map<number, Take> }): Promise<void> {
  for (const numbered of list) {
    const take = await playOn(numbered, side, { origin, stateFor });
    takes.set(numbered.n, take);
    console.log(`${side.name} ${numbered.n}: ${take.held === true ? 'holds' : take.error}`);
  }
}

async function playSide(side: Side, list: Numbered[], phase: 'pictures' | 'criteria', shots: Shot[]): Promise<Played> {
  const takes = new Map<number, Take>();
  const wanted = phase === 'pictures' ? side.pages.length : list.length;
  if (wanted === 0) return { takes, shots };
  try {
    const { origin, stop } = await side.start();
    const stateFor = setupStates(side.setup, origin);
    try {
      if (phase === 'pictures') shots = await shootPages(side.pages, { origin, stateFor });
      else await playAll(list, side, { origin, stateFor, takes });
    } finally {
      await stop();
    }
  } catch (error) {
    const reason = `${side.name === 'before' ? 'The base branch' : 'This branch'} couldn't run: ${reasonOf(error)}`;
    console.error(reason);
    if (phase === 'pictures') shots = side.pages.map(() => ({ problem: reason }));
    else for (const { n } of list) if (!takes.has(n)) takes.set(n, notPlayed(reason));
  }
  return { takes, shots };
}

function chosenOptions({ phone, dark, kept, locale }: PageOptions): Results['criteria'][number]['options'] {
  return { ...(phone ? { phone } : {}), ...(dark ? { dark } : {}), ...(kept ? { kept } : {}), ...(locale ? { locale } : {}) };
}

function resultOf({ n, criterion }: Numbered, before: Take | null, after: Take | null): Results['criteria'][number] {
  const { title, path: page, options, steps } = criterion;
  return {
    n,
    title,
    path: page,
    options: chosenOptions(options),
    steps: steps.map((step) => step.source),
    before,
    after,
    ...judge(before, after, options.kept === true),
  };
}

export async function record({ body, sha, baseSha, preview, base, pr, setup, pages, out }: Recording): Promise<Results> {
  await fs.mkdir(out, { recursive: true });
  const { criteria, problems, none } = parseCriteria(body);
  const numbered = criteria.map((criterion, i) => ({ n: i + 1, criterion }));
  const playable = numbered.filter(({ criterion }) => criterion.error === null);
  const shared = { setup, pages, out, looks: new Map(playable.map(({ n }) => [n, newLook()])) };
  const after = { name: 'after', start: pr, ...shared } as const;
  const before = { name: 'before', start: base, ...shared } as const;
  const baseList = playable.filter(({ criterion }) => !criterion.options.kept);
  // Both sides are photographed before any criterion changes data that they may share.
  const afterShots = (await playSide(after, playable, 'pictures', [])).shots;
  const beforeShots = (await playSide(before, baseList, 'pictures', [])).shots;
  const afters = await playSide(after, playable, 'criteria', afterShots);
  const befores = await playSide(before, baseList, 'criteria', beforeShots);
  const recorded = results.parse({
    version: FORMAT_VERSION,
    sha,
    baseSha,
    preview,
    problems,
    none,
    criteria: numbered.map((one) => {
      const took = afters.takes.get(one.n) ?? (one.criterion.error === null ? null : notPlayed(one.criterion.error));
      return resultOf(one, befores.takes.get(one.n) ?? null, took);
    }),
    pages: await comparePages(pages, { before: befores.shots, after: afters.shots }, out),
  } satisfies Results);
  await fs.writeFile(path.join(out, 'results.json'), `${JSON.stringify(recorded, null, 2)}\n`);
  return recorded;
}
