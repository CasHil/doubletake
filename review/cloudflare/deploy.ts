import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSite, buildWorker } from '../build.ts';
import type { Settings } from '../settings.ts';
import { setUp, type Deployed, type Setup } from './setup.ts';

const COMPATIBLE_SINCE = '2026-12-01';

export interface WranglerCall {
  args: string[];
  input?: string;
}

export interface Deploy extends Setup {
  dryRun: boolean;
  githubToken: string | undefined;
  folder: string;
  wrangler: (call: WranglerCall) => void;
}

interface Built {
  settings: Settings;
  build: string;
  deployed: Deployed;
}

export function pagesConfig({ settings, build, deployed }: Built): object {
  return {
    name: settings.cloudflareProject,
    pages_build_output_dir: 'public',
    compatibility_date: COMPATIBLE_SINCE,
    kv_namespaces: [{ binding: 'STORE', id: deployed.storeId }],
    vars: { SETTINGS: JSON.stringify(settings), BUILD: build, ACCESS_AUD: deployed.aud },
  };
}

export async function deploy(options: Deploy): Promise<string> {
  const { settings, emails, githubToken, folder, dryRun, print, wrangler } = options;
  if (!githubToken && !dryRun) throw new Error('Set DOUBLETAKE_GITHUB_TOKEN to a token that can read and merge your pull requests.');
  const deployed = await setUp(options);
  const files = join(folder, 'public');
  mkdirSync(folder, { recursive: true });
  const build = await buildSite(settings.title, files);
  await buildWorker(files);
  writeFileSync(join(folder, 'wrangler.json'), JSON.stringify(pagesConfig({ settings, build, deployed }), null, 2));
  const project = ['--project-name', settings.cloudflareProject];
  const calls: WranglerCall[] = [
    { args: ['pages', 'secret', 'put', 'GITHUB_TOKEN', ...project], input: githubToken ?? '' },
    { args: ['pages', 'secret', 'put', 'REVIEWER_EMAILS', ...project], input: emails ?? '' },
    { args: ['pages', 'deploy', ...project, '--branch', 'main', '--commit-dirty=true'] },
  ];
  for (const call of calls) {
    print(`${dryRun ? 'Would run' : 'Running'} wrangler ${call.args.join(' ')}`);
    if (!dryRun) wrangler(call);
  }
  return `https://${deployed.host}`;
}
