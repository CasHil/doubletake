import { createHash } from 'node:crypto';
import { readFileSync, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

export interface Demo {
  madeFrom: string[];
  makes: string[];
}

const filesIn = (path: string): string[] =>
  statSync(join(ROOT, path)).isFile() ? [path] : readdirSync(join(ROOT, path)).toSorted().flatMap((name) => filesIn(`${path}/${name}`));

export function stampOf({ madeFrom }: Demo): string {
  const hash = createHash('sha256');
  for (const file of madeFrom.flatMap(filesIn).filter((name) => !name.endsWith('.test.ts'))) hash.update(`${file}\n`).update(readFileSync(join(ROOT, file)));
  return hash.digest('hex').slice(0, 16);
}
