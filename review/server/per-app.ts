import type { Results } from '../../format/results.ts';

type Pictures = Record<'before' | 'after', string | null>;

function from(app: string | undefined, results: Results): Results {
  const at = <T extends string | null>(file: T): T | string => (file === null || app === undefined ? file : `${app}/${file}`);
  const pair = ({ before, after }: Pictures): Pictures => ({ before: at(before), after: at(after) });
  return {
    ...results,
    criteria: results.criteria.map((c) => ({ ...c, before: c.before && { ...c.before, clip: at(c.before.clip) }, after: c.after && { ...c.after, clip: at(c.after.clip) } })),
    pages: results.pages.map((page) => ({ ...page, ...pair(page), spots: page.spots.map((spot) => ({ before: at(spot.before), after: at(spot.after) })) })),
  };
}

export function together(perApp: Results[]): Results | null {
  const played = new Set(perApp.map(({ app }) => app?.name));
  const [first] = perApp;
  if (!first || perApp.some(({ app }) => !app || app.all.some((name) => !played.has(name)))) return null;
  const { app: _one, ...shared } = first;
  const all = perApp.map((results) => from(results.app?.name, results));
  const byNumber = new Map(all.flatMap(({ criteria }) => criteria).map((criterion) => [criterion.n, criterion]));
  return {
    ...shared,
    preview: perApp.find(({ preview }) => preview !== null)?.preview ?? null,
    problems: [...new Set(all.flatMap(({ problems }) => problems))],
    criteria: [...byNumber.values()].toSorted((a, b) => a.n - b.n),
    pages: all.flatMap(({ pages }) => pages),
  };
}
