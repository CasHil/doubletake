import fs from 'node:fs/promises';
import path from 'node:path';
import { givenOf, LETTERS, VERSIONS_FILE, versions, type AskedVersions, type Place, type Versions } from '../format/versions.ts';
import { firstLine } from './errors.ts';
import { newFraming } from './film/close-up.ts';
import { editGrid, type Labelled } from './film/grid.ts';
import { DESKTOP } from './film/take.ts';
import { playSide, type Recording } from './record.ts';
import { removeFolder } from './remove.ts';

const CLIP = 'versions.webp';
const NOW = 0;

type Asked = Omit<Recording, 'body' | 'pages'> & { asked: AskedVersions };
type Sides = Record<'before' | 'after', Awaited<ReturnType<typeof playSide>>>;

interface Clip {
  clip: Versions['clip'];
  places: Map<number, Place>;
  problems: string[];
}

function filmsOf({ criteria }: AskedVersions, { before, after }: Sides): (Labelled & { n: number })[] {
  const all = criteria.map(({ title }, i) => ({ n: i + 1, letter: LETTERS[i] ?? '', title, reel: after.reels.get(i + 1) }));
  return [{ n: NOW, letter: 'Now', title: '', reel: before.reels.get(1) }, ...all].flatMap(({ reel, ...label }) => (reel ? [{ ...label, reel }] : []));
}

async function makeClip([first, ...others]: ReturnType<typeof filmsOf>, out: string): Promise<Clip> {
  if (!first) return { clip: null, places: new Map(), problems: [] };
  try {
    const { width, height, places } = await editGrid([first, ...others], path.join(out, CLIP));
    const placed = [first, ...others].flatMap(({ n }, i): [number, Place][] => (places[i] ? [[n, places[i]]] : []));
    return { clip: { file: CLIP, width, height }, places: new Map(placed), problems: [] };
  } catch (error) {
    return { clip: null, places: new Map(), problems: [firstLine(error)] };
  }
}

const played = ({ takes }: Sides['after'], n: number, unread: string | null | undefined): Omit<Versions['now'], 'place'> => ({ held: takes.get(n)?.held ?? null, error: unread ?? takes.get(n)?.error ?? null });

export async function recordVersions({ asked, sha, baseSha, preview, base, pr, setup, out, desktop = DESKTOP }: Asked): Promise<Versions> {
  await fs.mkdir(out, { recursive: true });
  const numbered = asked.problems.length > 0 ? [] : asked.criteria.map((criterion, i) => ({ n: i + 1, criterion }));
  const playable = numbered.filter(({ criterion }) => criterion.error === null);
  const films = await fs.mkdtemp(path.join(out, '.film-'));
  const shared = { setup, pages: [], films, desktop, looks: new Map(playable.map(({ n }) => [n, newFraming()])) };
  const after = await playSide({ name: 'after', start: pr, ...shared }, playable);
  const before = await playSide({ name: 'before', start: base, ...shared }, playable.filter(({ n }) => n === 1));
  const { clip, places, problems } = await makeClip(filmsOf(asked, { before, after }), out);
  await removeFolder(films);
  const recorded = versions.parse({
    version: 1,
    sha,
    baseSha,
    preview,
    problems: [...asked.problems, ...problems],
    phone: asked.criteria[0]?.options.phone === true,
    clip,
    now: { ...played(before, 1, asked.criteria[0]?.error), place: places.get(NOW) ?? null },
    versions: asked.criteria.map(({ title, path: page, options, steps, error }, i) => ({
      letter: LETTERS[i] ?? LETTERS[0],
      title,
      given: givenOf({ path: page, options }),
      steps: steps.map(({ source }) => source),
      ...played(after, i + 1, error),
      place: places.get(i + 1) ?? null,
    })),
  } satisfies Versions);
  await fs.writeFile(path.join(out, VERSIONS_FILE), `${JSON.stringify(recorded, null, 2)}\n`);
  return recorded;
}
