import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

export interface Demo {
  script: string;
  shows: string[];
  makes: string[];
}

const IMPORT = /^(?:import|export) (?!type )(?:[^;']* from )?'(\.[^']+)';/gm;

const read = (file: string): Buffer => readFileSync(join(ROOT, file));

const filesIn = (path: string): string[] =>
  statSync(join(ROOT, path)).isFile() ? [path] : readdirSync(join(ROOT, path)).flatMap((name) => filesIn(join(path, name)));

function codeOf(script: string): Set<string> {
  const found = new Set([script]);
  for (const file of found) for (const [, imported = ''] of read(file).toString().matchAll(IMPORT)) found.add(join(file, '..', imported));
  return found;
}

export const madeFrom = ({ script, shows }: Demo): string[] =>
  [...new Set([...codeOf(script), ...shows.flatMap(filesIn)])].filter((file) => !file.endsWith('.test.ts')).toSorted();

export function stampOf(demo: Demo): string {
  const hash = createHash('sha256');
  for (const file of madeFrom(demo)) hash.update(`${file}\n`).update(read(file));
  return hash.digest('hex').slice(0, 16);
}
