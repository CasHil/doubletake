import path from 'node:path';
import type { Results } from '../../format/results.ts';

type Pictures = Pick<Results['pages'][number], 'before' | 'after' | 'spots'>;

const picturesOf = ({ before, after, spots }: Pictures): (string | null | undefined)[] => [before, after, ...spots.flatMap((spot) => [spot.before, spot.after, spot.clip])];

export function filesOf({ criteria, pages }: Pick<Results, 'criteria' | 'pages'>): string[] {
  const clips = criteria.flatMap(({ before, after, both, end }) => [before?.clip, after?.clip, both?.sideBySide, both?.stacked, ...(end ? picturesOf(end) : [])]);
  return ['results.json', ...clips, ...pages.flatMap(picturesOf)].filter((file) => typeof file === 'string').map((name) => path.basename(name));
}
