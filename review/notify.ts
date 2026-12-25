import { command, runCommand } from './cli.ts';
import { findStore, remoteStore } from './cloudflare/kv.ts';
import { github } from './server/github.ts';
import { notify } from './server/notify.ts';
import { remembering, storeShelf } from './server/remember.ts';

await runCommand(async () => {
  const { settings, api, print } = command();
  const token = process.env['DOUBLETAKE_GITHUB_TOKEN'];
  const id = await findStore(api, settings.cloudflareProject);
  if (!token || !id) throw new Error(token ? 'No store yet: run the deploy first.' : 'Set DOUBLETAKE_GITHUB_TOKEN.');
  const store = remoteStore(api, id);
  const answers = await storeShelf(store);
  const lines = await notify({
    settings,
    store,
    github: github(token, remembering((url, init) => fetch(url, init), answers)),
    pause: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
    contact: `https://${settings.hostname ?? `${settings.cloudflareProject}.pages.dev`}`,
    post: async (endpoint, headers) => (await fetch(endpoint, { method: 'POST', headers })).status,
  }).finally(() => answers.save().catch((error: unknown) => { print(`Answers not saved: ${String(error)}`); }));
  for (const line of lines) print(line);
});
