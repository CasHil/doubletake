import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { cloudflare, type Cloudflare } from './cloudflare/api.ts';
import { parseSettings, type Settings } from './settings.ts';

const DEFAULT = join(import.meta.dirname, 'settings.json');

export interface Command {
  settings: Settings;
  api: Cloudflare;
  dryRun: boolean;
  print: (line: string) => void;
}

const print = (line: string): void => { console.log(line); };

export function command(args: string[] = process.argv.slice(2), env: NodeJS.ProcessEnv = process.env): Command {
  const { values } = parseArgs({ args, options: { settings: { type: 'string', default: DEFAULT }, 'dry-run': { type: 'boolean', default: false } } });
  if (!existsSync(values.settings)) throw new Error(`No settings at ${values.settings}. Copy examples/review-app/doubletake.json, fill it in and pass it with --settings.`);
  const dryRun = values['dry-run'];
  const api = cloudflare({ account: env['CLOUDFLARE_ACCOUNT_ID'], token: env['CLOUDFLARE_API_TOKEN'], base: env['CLOUDFLARE_API_BASE_URL'], dryRun, print });
  return { settings: parseSettings(readFileSync(values.settings, 'utf8')), api, dryRun, print };
}

export async function runCommand(work: () => Promise<void>): Promise<void> {
  await work().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
