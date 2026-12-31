import type { Locator } from 'playwright';
import type { Area } from '../action/steps/area.ts';

export interface Candidate {
  code: string;
  locator: Locator;
}

export interface Root {
  code: string;
  locator: Area;
}

export async function pointsAt(locator: Locator, target: Locator): Promise<boolean> {
  if ((await locator.count()) !== 1) return false;
  const element = await target.elementHandle();
  return element !== null && (await locator.evaluate((found, wanted) => found === wanted, element));
}
