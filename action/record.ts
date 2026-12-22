import fs from 'node:fs/promises';
import path from 'node:path';
import { parseCriteria, type Criterion, type PageOptions } from '../format/criteria.ts';
import { FORMAT_VERSION, judge, results, type Results, type Take } from '../format/results.ts';
import type { StartApp } from './apps.ts';
import { CouldNotRun, firstLine } from './errors.ts';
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
  out: string;
}

const reasonOf = (error: unknown): string => (error instanceof CouldNotRun ? error.message : `Couldn't run: ${firstLine(error)}`);

async function playOn({ n, criterion }: Numbered, side: Side, { origin, stateFor }: { origin: string; stateFor: StateFor }): Promise<Take> {
  try {
    const storageState = await stateFor(criterion.options);
    return await recordTake(criterion, { origin, storageState, clip: path.join(side.out, `${n}-${side.name}.gif`) });
  } catch (error) {
    return notPlayed(reasonOf(error));
  }
}

async function playSide(side: Side, list: Numbered[]): Promise<Map<number, Take>> {
  const takes = new Map<number, Take>();
  if (list.length === 0) return takes;
  try {
    const { origin, stop } = await side.start();
    const stateFor = setupStates(side.setup, origin);
    try {
      for (const numbered of list) {
        const take = await playOn(numbered, side, { origin, stateFor });
        takes.set(numbered.n, take);
        console.log(`${side.name} ${numbered.n}: ${take.held === true ? 'holds' : take.error}`);
      }
    } finally {
      await stop();
    }
  } catch (error) {
    const reason = `${side.name === 'before' ? 'The base branch' : 'This branch'} couldn't run: ${reasonOf(error)}`;
    console.error(reason);
    for (const { n } of list) if (!takes.has(n)) takes.set(n, notPlayed(reason));
  }
  return takes;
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

export async function record({ body, sha, baseSha, preview, base, pr, setup, out }: Recording): Promise<Results> {
  await fs.mkdir(out, { recursive: true });
  const { criteria, problems, none } = parseCriteria(body);
  const numbered = criteria.map((criterion, i) => ({ n: i + 1, criterion }));
  const playable = numbered.filter(({ criterion }) => criterion.error === null);
  const befores = await playSide({ name: 'before', start: base, setup, out }, playable.filter(({ criterion }) => !criterion.options.kept));
  const afters = await playSide({ name: 'after', start: pr, setup, out }, playable);
  const recorded = results.parse({
    version: FORMAT_VERSION,
    sha,
    baseSha,
    preview,
    problems,
    none,
    criteria: numbered.map((one) => {
      const after = afters.get(one.n) ?? (one.criterion.error === null ? null : notPlayed(one.criterion.error));
      return resultOf(one, befores.get(one.n) ?? null, after);
    }),
  } satisfies Results);
  await fs.writeFile(path.join(out, 'results.json'), `${JSON.stringify(recorded, null, 2)}\n`);
  return recorded;
}
