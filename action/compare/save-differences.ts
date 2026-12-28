import fs from 'node:fs/promises';
import path from 'node:path';
import type { Comparison } from '../../format/results.ts';
import { messageOf } from '../errors.ts';
import { readPicture, toPng, type Picture } from './pixels.ts';
import { spotsIn } from './changed-areas.ts';

const MOST_SPOTS = 12;

export type Pictures = Record<'before' | 'after', Buffer>;

async function saveSpots(name: string, pictures: Pictures, out: string): Promise<Pick<Comparison, 'spots' | 'moreSpots'>> {
  const [before, after] = await Promise.all([readPicture(pictures.before), readPicture(pictures.after)]);
  const found = spotsIn({ before, after });
  const save = async (file: string, picture: Picture): Promise<string> => {
    await fs.writeFile(path.join(out, file), await toPng(picture));
    return file;
  };
  const spots = await Promise.all(found.slice(0, MOST_SPOTS).map(async (spot, i) => ({
    before: await save(`${name}-spot-${i + 1}-before.png`, spot.before),
    after: await save(`${name}-spot-${i + 1}-after.png`, spot.after),
  })));
  return { spots, moreSpots: found.length - spots.length };
}

export async function comparePictures(name: string, pictures: Pictures, out: string): Promise<Comparison> {
  const files = { before: `${name}-before.png`, after: `${name}-after.png` };
  await fs.writeFile(path.join(out, files.before), pictures.before);
  await fs.writeFile(path.join(out, files.after), pictures.after);
  const spots = await saveSpots(name, pictures, out).catch((error: unknown) => {
    console.error(`The changed places of ${name} couldn't be cut out: ${messageOf(error)}`);
    return { spots: [], moreSpots: 0 };
  });
  return { look: 'different', reason: null, ...files, ...spots };
}
