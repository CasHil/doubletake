import { parseSettings, type Settings } from '../settings.ts';
import { certSource, type CertOf, type Fetcher } from './access.ts';
import type { App, Store } from './feed.ts';
import { gate } from './gate.ts';
import { github } from './github.ts';
import { cacheShelf, remembering } from './remember.ts';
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
  const asks = request.method === 'GET' ? remembering(outward, cacheShelf((name) => caches.open(name))) : outward;
  const app: App = { settings, store: env.STORE, github: github(env.GITHUB_TOKEN ?? '', asks), pause };
  return (await handle(request, app, env.BUILD)) ?? env.ASSETS.fetch(request);
}

export default {
  fetch: async (request: Request, env: Env): Promise<Response> => secured(await answer(request, env, parseSettings(env.SETTINGS))),
};
