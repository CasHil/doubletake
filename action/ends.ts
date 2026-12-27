import type { Page } from 'playwright';
import type { Comparison } from '../format/results.ts';
import { comparePictures } from './closeups.ts';
import { firstLine } from './errors.ts';
import { hideCursor } from './overlay.ts';
import { readPicture } from './picture.ts';
import { takePicture } from './screenshot.ts';
import { alikeToAVisitor } from './spots.ts';

const STILL_FOR = 700;
const MOVES = 'It kept moving, so the end could not be compared.';

export type End = { picture: Buffer } | { problem: string };

export async function takeEnd(page: Page): Promise<End> {
  const shoot = (): Promise<Buffer> => takePicture(page, { animations: 'disabled', scale: 'css' });
  try {
    await hideCursor(page);
    const picture = await shoot();
    await page.waitForTimeout(STILL_FOR);
    return picture.equals(await shoot()) ? { picture } : { problem: MOVES };
  } catch (error) {
    return { problem: `The end could not be compared: ${firstLine(error)}` };
  }
}

async function looksAlike(before: Buffer, after: Buffer): Promise<boolean> {
  return before.equals(after) || alikeToAVisitor({ before: await readPicture(before), after: await readPicture(after) });
}

export async function compareEnds(n: number, { before, after }: Record<'before' | 'after', End | undefined>, out: string): Promise<Comparison | null> {
  if (!before || !after) return null;
  const nothing = { before: null, after: null, spots: [], moreSpots: 0 };
  if ('problem' in after) return { ...nothing, look: 'unchecked', reason: after.problem };
  if ('problem' in before) return { ...nothing, look: 'unchecked', reason: before.problem };
  if (await looksAlike(before.picture, after.picture)) return { ...nothing, look: 'same', reason: null };
  return comparePictures(`${n}-end`, { before: before.picture, after: after.picture }, out);
}
