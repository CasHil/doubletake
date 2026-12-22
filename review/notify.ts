import { command, runCommand } from './cli.ts';
import { findStore, remoteStore } from './cloudflare/kv.ts';
import { github } from './server/github.ts';
import { notify } from './server/notify.ts';

await runCommand(async () => {
  const { settings, api, print } = command();
  const token = process.env['DOUBLETAKE_GITHUB_TOKEN'];
  const id = await findStore(api, settings.cloudflareProject);
  if (!token || !id) throw new Error(token ? 'No store yet: run the deploy first.' : 'Set DOUBLETAKE_GITHUB_TOKEN.');
  const lines = await notify({
    settings,
    store: remoteStore(api, id),
    github: github(token, fetch),
    pause: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
    contact: `https://${settings.hostname ?? `${settings.cloudflareProject}.pages.dev`}`,
    post: async (endpoint, headers) => (await fetch(endpoint, { method: 'POST', headers })).status,
  });
  for (const line of lines) print(line);
});
