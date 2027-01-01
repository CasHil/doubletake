import path from 'node:path';
import type { Results } from '../../format/results.ts';
import { withBrowser } from '../browser/launch.ts';
import { messageOf } from '../errors.ts';
import type { Changed, Sides } from './marks.ts';
import { filmPlace } from './place.ts';
import type { Look } from './place-scene.ts';

const MOST_CLIPS = 12;
const AT_ONCE = 2;

export interface FilmedPage extends Sides<Look> {
  name: string;
  places: Sides<Changed[]>[];
}

type Page = Results['pages'][number];

interface Wanted {
  film: FilmedPage;
  nth: number;
  repeats: number;
  phone: boolean;
}

function inTurn(compared: { page: Page; film: FilmedPage | null }[]): Wanted[] {
  const seen = new Map<string, number>();
  const wanted = new Map<string, Wanted>();
  for (const { page, film } of compared) {
    if (!film || wanted.has(`${film.name} 0`)) continue;
    const change = JSON.stringify([page.words, page.spots.length, page.options]);
    const repeats = page.words.length === 0 ? 0 : (seen.get(change) ?? 0);
    seen.set(change, repeats + 1);
    for (const nth of page.spots.keys()) wanted.set(`${film.name} ${nth}`, { film, nth, repeats, phone: page.options.phone === true });
  }
  return [...wanted.values()].toSorted((a, b) => a.repeats - b.repeats || a.nth - b.nth || Number(b.phone) - Number(a.phone));
}

const withClip = (spot: Page['spots'][number], clip: string | undefined): Page['spots'][number] => (clip === undefined ? spot : { ...spot, clip });

export async function filmPlaces(compared: { page: Page; film: FilmedPage | null }[], { out, folder }: { out: string; folder: string }): Promise<Page[]> {
  const clips = new Map<string, string>();
  const waiting = inTurn(compared).slice(0, MOST_CLIPS).values();
  if (compared.some(({ film }) => film !== null)) {
    await withBrowser((browser) => Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (const { film, nth } of waiting) {
        const changed = film.places[nth];
        const clip = `${film.name}-spot-${nth + 1}.webp`;
        if (!changed) continue;
        await filmPlace(browser, { before: film.before, after: film.after, changed, others: film.places.filter((_, i) => i !== nth) }, { file: path.join(out, clip), folder: path.join(folder, `${film.name}-${nth}`) })
          .then(() => clips.set(clip, clip), (error: unknown) => console.error(`${clip} couldn't be made: ${messageOf(error)}`));
      }
    }))).catch((error: unknown) => console.error(`The changed places couldn't be filmed: ${messageOf(error)}`));
  }
  return compared.map(({ page, film }) => ({ ...page, spots: page.spots.map((spot, nth) => withClip(spot, clips.get(`${film?.name}-spot-${nth + 1}.webp`))) }));
}
