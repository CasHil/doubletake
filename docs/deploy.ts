import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runCommand } from '../review/cli.ts';
import { cloudflare } from '../review/cloudflare/api.ts';
import { ensureHostname, ensureProject } from '../review/cloudflare/pages.ts';
import { build } from './site.ts';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(import.meta.dirname, 'dist');
const print = (line: string): void => { console.log(line); };

await runCommand(async () => {
  const { values } = parseArgs({ options: { project: { type: 'string' }, hostname: { type: 'string' }, 'dry-run': { type: 'boolean', default: false } } });
  const { project, hostname, 'dry-run': dryRun } = values;
  if (!project || !hostname) throw new Error('Pass --project and --hostname.');
  const api = cloudflare({ account: process.env['CLOUDFLARE_ACCOUNT_ID'], token: process.env['CLOUDFLARE_API_TOKEN'], base: process.env['CLOUDFLARE_API_BASE_URL'], dryRun, print });
  build(OUT);
  const subdomain = await ensureProject(api, project);
  const deploy = ['pages', 'deploy', OUT, '--project-name', project, '--branch', 'main', '--commit-dirty=true'];
  if (dryRun) print(`Would run wrangler ${deploy.join(' ')}`);
  else execFileSync(join(ROOT, 'node_modules', '.bin', 'wrangler'), deploy, { cwd: ROOT, stdio: 'inherit' });
  await ensureHostname({ api, print }, { project, hostname, subdomain });
  print(dryRun ? 'Dry run: nothing was deployed.' : `The documentation is at https://${hostname}.`);
});
