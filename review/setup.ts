import { command, runCommand } from './cli.ts';
import { setUp } from './cloudflare/setup.ts';

await runCommand(async () => {
  const run = command();
  const { host } = await setUp({ ...run, emails: process.env['REVIEWER_EMAILS'] });
  run.print(run.dryRun ? 'Dry run: nothing was changed.' : `Set up. The app will be at https://${host} once it is deployed.`);
});
