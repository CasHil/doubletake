import { parseSettings, type Settings } from '../settings.ts';
import { certSource, type CertOf, type Fetcher } from './access.ts';
import type { App, Store } from './feed.ts';
import { gate } from './gate.ts';
import { github } from './github.ts';
import { cacheStore, remembering, storeShelf } from './remember.ts';
import { handle, secured } from './routes.ts';

export interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  STORE: Store;
  SETTINGS: string;
  BUILD: string;
  ACCESS_AUD?: string;
  REVIEWER_EMAILS?: string;
  GITHUB_TOKEN?: string;
}

const outward: Fetcher = (url, init) => fetch(url, init);
const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

const certSources = new Map<string, CertOf>();

function certsOf(team: string): CertOf {
  const source = certSources.get(team) ?? certSource(team, outward);
  certSources.set(team, source);
  return source;
}

async function answer(request: Request, env: Env, settings: Settings): Promise<Response> {
  const team = settings.accessTeam;
  const refused = await gate(request, { team, aud: env.ACCESS_AUD, emails: env.REVIEWER_EMAILS, certOf: certsOf(team) });
  if (refused) return refused;
  const url = new URL(request.url);
  const reads = request.method === 'GET' && url.pathname.startsWith('/api/');
  const answers = reads ? await storeShelf(cacheStore((name) => caches.open(name), url)) : null;
  const app: App = { settings, store: env.STORE, github: github(env.GITHUB_TOKEN ?? '', answers ? remembering(outward, answers) : outward), pause };
  const response = await handle(request, app, env.BUILD);
  await answers?.save().catch(() => undefined);
  return response ?? env.ASSETS.fetch(request);
}

export default {
  fetch: async (request: Request, env: Env): Promise<Response> => secured(await answer(request, env, parseSettings(env.SETTINGS))),
};
