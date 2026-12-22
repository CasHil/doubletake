import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { command, runCommand } from './cli.ts';
import { deploy, type WranglerCall } from './cloudflare/deploy.ts';

const WRANGLER = join(import.meta.dirname, '..', 'node_modules', '.bin', 'wrangler');
const folder = join(import.meta.dirname, 'dist');

const wrangler = ({ args, input = '' }: WranglerCall): void => {
  execFileSync(WRANGLER, args, { cwd: folder, input, stdio: ['pipe', 'inherit', 'inherit'] });
};

await runCommand(async () => {
  const run = command();
  const url = await deploy({ ...run, emails: process.env['REVIEWER_EMAILS'], githubToken: process.env['DOUBLETAKE_GITHUB_TOKEN'], folder, wrangler });
  run.print(run.dryRun ? 'Dry run: nothing was deployed.' : `Deployed to ${url}.`);
});
