import type { Page } from 'playwright';
import type { Comparison, Take } from '../../format/results.ts';
import { comparePictures } from './save-differences.ts';
import { firstLine } from '../errors.ts';
import { looksAlike, onlyRedrawn } from './harmless-differences.ts';
import { hideCursor } from '../film/overlay.ts';
import { readPicture } from './pixels.ts';
import { takePicture } from '../browser/screenshot.ts';

const STILL_FOR = 700;
const MOVES = 'It kept moving, so the end could not be compared.';

export type End = { picture: Buffer } | { problem: string };

export type Ended = { held: Take['held'] | undefined; end: End | undefined };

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

async function isSame(before: Buffer, after: Buffer): Promise<boolean> {
  if (before.equals(after)) return true;
  const pictures = { before: await readPicture(before), after: await readPicture(after) };
  return looksAlike(pictures) || onlyRedrawn(pictures);
}

export async function compareEnds(n: number, sides: Record<'before' | 'after', Ended>, out: string): Promise<Comparison | null> {
  const [before, after] = [sides.before.end, sides.after.end];
  if (!sides.before.held || !sides.after.held || !before || !after) return null;
  const nothing = { before: null, after: null, spots: [], moreSpots: 0 };
  if ('problem' in after) return { ...nothing, look: 'unchecked', reason: after.problem };
  if ('problem' in before) return { ...nothing, look: 'unchecked', reason: before.problem };
  if (await isSame(before.picture, after.picture)) return { ...nothing, look: 'same', reason: null };
  return (await comparePictures(`${n}-end`, { before: before.picture, after: after.picture }, out)).comparison;
}
