import fs from 'node:fs/promises';
import { until } from './browser/page.ts';

const LONGEST = 5000;

export async function removeFolder(folder: string, longest = LONGEST): Promise<void> {
  const removed = await until(() => fs.rm(folder, { recursive: true, force: true }).then(() => true, () => null), longest);
  if (!removed) console.error(`Left ${folder} behind, because it couldn't be removed.`);
}
