import { ALLOW_MORE, parseCriteria, type Criterion } from '../format/criteria.ts';

export interface Run {
  criterion: Criterion;
  titles: { text: string; step: number }[];
}

function withPart(runs: Run[], part: Criterion): Run[] {
  const last = runs.at(-1);
  const goesOn = last !== undefined && part.error?.startsWith('No "Given" line') === true && part.steps.length > 0;
  if (!goesOn) return [...runs, { criterion: part, titles: [{ text: part.title, step: 0 }] }];
  const { criterion, titles } = last;
  return [...runs.slice(0, -1), { criterion: { ...criterion, steps: [...criterion.steps, ...part.steps] }, titles: [...titles, { text: part.title, step: criterion.steps.length }] }];
}

export function runsIn(body: string): Run[] {
  const { criteria, problems } = parseCriteria(`${ALLOW_MORE}\n${body}`);
  const runs = criteria.reduce(withPart, []);
  const unreadable = runs.flatMap(({ criterion: { error, title } }) => (error === null ? [] : [`"${title}": ${error}`]));
  if (problems.length + unreadable.length > 0) throw new Error([...problems, ...unreadable].join('\n'));
  if (runs.length === 0) throw new Error('There is nothing to film: the "## Criteria" section has no steps.');
  return runs;
}
