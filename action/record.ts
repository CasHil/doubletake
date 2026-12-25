import fs from 'node:fs/promises';
import path from 'node:path';
import { parseCriteria, type AppPage, type PageOptions } from '../format/criteria.ts';
import { FORMAT_VERSION, judge, results, type Results, type Take } from '../format/results.ts';
import type { StartApp } from './apps.ts';
import { CouldNotRun, firstLine } from './errors.ts';
import { newLook, type Look } from './focus.ts';
import { comparePages, shootPages, type Shot } from './pages.ts';
import { setupStates, type StateFor } from './setup.ts';
import { notPlayed, recordTake } from './take.ts';
import { shareOf, type AppOfMany, type Numbered } from './which-app.ts';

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
  app?: AppOfMany | null;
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

async function playSide(side: Side, list: Numbered[]): Promise<Played> {
  const takes = new Map<number, Take>();
  let shots: Shot[] = [];
  if (list.length + side.pages.length === 0) return { takes, shots };
  try {
    const { origin, stop } = await side.start();
    const stateFor = setupStates(side.setup, origin);
    try {
      shots = await shootPages(side.pages, { origin, stateFor });
      await playAll(list, side, { origin, stateFor, takes });
    } finally {
      await stop();
    }
  } catch (error) {
    const reason = `${side.name === 'before' ? 'The base branch' : 'This branch'} couldn't run: ${reasonOf(error)}`;
    console.error(reason);
    for (const { n } of list) if (!takes.has(n)) takes.set(n, notPlayed(reason));
    shots = side.pages.map(() => ({ problem: reason }));
  }
  return { takes, shots };
}

function chosenOptions({ phone, dark, kept, locale, app }: PageOptions): Results['criteria'][number]['options'] {
  return { ...(phone ? { phone } : {}), ...(dark ? { dark } : {}), ...(kept ? { kept } : {}), ...(locale ? { locale } : {}), ...(app ? { app } : {}) };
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

export async function record({ body, sha, baseSha, preview, base, pr, setup, pages: listed, out, app = null }: Recording): Promise<Results> {
  await fs.mkdir(out, { recursive: true });
  const { criteria, problems, none } = parseCriteria(body);
  const numbered = shareOf(criteria.map((criterion, i) => ({ n: i + 1, criterion })), app);
  const pages = listed.map((page) => ({ ...page, options: { ...page.options, ...(app ? { app: app.name } : {}) } }));
  const playable = numbered.filter(({ criterion }) => criterion.error === null);
  const shared = { setup, pages, out, looks: new Map(playable.map(({ n }) => [n, newLook()])) };
  const afters = await playSide({ name: 'after', start: pr, ...shared }, playable);
  const befores = await playSide({ name: 'before', start: base, ...shared }, playable.filter(({ criterion }) => !criterion.options.kept));
  const recorded = results.parse({
    version: FORMAT_VERSION,
    sha,
    baseSha,
    preview,
    problems,
    none,
    criteria: numbered.map((one) => {
      const after = afters.takes.get(one.n) ?? (one.criterion.error === null ? null : notPlayed(one.criterion.error));
      return resultOf(one, befores.takes.get(one.n) ?? null, after);
    }),
    pages: await comparePages(pages, { before: befores.shots, after: afters.shots }, out),
    ...(app ? { app: { ...app, elsewhere: criteria.length - numbered.length } } : {}),
  } satisfies Results);
  await fs.writeFile(path.join(out, 'results.json'), `${JSON.stringify(recorded, null, 2)}\n`);
  return recorded;
}
