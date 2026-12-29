import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const fileAt = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

const PICTURES = 'https://raw.githubusercontent.com/CasHil/doubletake';

export const forNpm = (readme: string, version: string): string => readme.replaceAll(`${PICTURES}/main/`, `${PICTURES}/v${version}/`);
export const forGitHub = (readme: string, version: string): string => readme.replaceAll(`${PICTURES}/v${version}/docs/images/`, `${PICTURES}/main/docs/images/`);

if (import.meta.main) {
  const { version } = z.object({ version: z.string() }).parse(JSON.parse(readFileSync(fileAt('../package.json'), 'utf8')));
  const change = z.enum(['npm', 'github']).parse(process.argv[2]) === 'npm' ? forNpm : forGitHub;
  writeFileSync(fileAt('../README.md'), change(readFileSync(fileAt('../README.md'), 'utf8'), version));
}
