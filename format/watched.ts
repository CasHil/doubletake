import { parseStep } from './criteria.ts';
import type { Results } from './results.ts';

type Criterion = Results['criteria'][number];
type Page = Results['pages'][number];
type Recorded = Pick<Results, 'criteria' | 'pages'>;

const spoken = (kind: string, text: string): string => `${kind} ${text.replace(/\s+/g, ' ').trim().toLowerCase()}`;
const viewOf = ({ phone = false, dark = false, locale = '' }: Page['options']): string => JSON.stringify([phone, dark, locale]);
const changeOf = ({ words, spots }: Page): string => JSON.stringify([words, spots.length]);
const textsOf = ({ words }: Page): string[] => words.filter(({ kind }) => kind !== 'gap').map(({ kind, text }) => spoken(kind, text));

const onlyTextChanged = ({ look, reason, words, spots, moreSpots }: Page): boolean =>
  look === 'different' && reason === null && words.length > 0 && moreSpots === 0 && spots.length > 0 && spots.length <= words.filter(({ kind }) => kind === 'gap').length + 1;

const SHOWS = new Map([['see', 'added'], ['not see', 'removed']]);

function textsSeenIn({ steps }: Criterion): Set<string> | null {
  const texts = new Set<string>();
  for (const step of steps.map(parseStep)) {
    if ('error' in step || step.verb === 'go to') return null;
    const kind = SHOWS.get(step.verb);
    if (kind) texts.add(spoken(kind, String(step.args[0])));
  }
  return texts;
}

function shows({ criterion, page }: { criterion: Criterion; page: Page }): boolean {
  const { verdict, options, path } = criterion;
  if (verdict !== 'pass' || options.kept === true || path !== page.path || viewOf(options) !== viewOf(page.options)) return false;
  const seen = textsSeenIn(criterion);
  return textsOf(page).every((text) => seen?.has(text));
}

export function watchedIn({ criteria, pages }: Recorded): Map<Page, number> {
  const clips = new Map<string, number>();
  const candidates = pages.filter(onlyTextChanged);
  for (const page of candidates) {
    const clip = criteria.findLast((criterion) => shows({ criterion, page }));
    if (clip) clips.set(changeOf(page), Math.max(clip.n, clips.get(changeOf(page)) ?? 0));
  }
  return new Map(candidates.flatMap((page) => {
    const n = clips.get(changeOf(page));
    return n === undefined ? [] : [[page, n] as const];
  }));
}
