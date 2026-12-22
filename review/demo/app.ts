import type { App, Store } from '../server/feed.ts';
import { github } from '../server/github.ts';
import { parseSettings } from '../settings.ts';
import type { ListingStore } from '../server/push.ts';
import type { FakeGitHub } from './github.ts';

export function memoryStore(data: Map<string, string> = new Map()): ListingStore {
  return {
    get: async (key) => data.get(key) ?? null,
    put: async (key, value) => { data.set(key, value); },
    delete: async (key) => { data.delete(key); },
    list: async (prefix) => [...data].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value })),
  };
}

export function appOn(fake: FakeGitHub, extra: object = {}, store: Store = memoryStore()): App {
  const settings = parseSettings(JSON.stringify({ show: { owner: 'acme' }, cloudflareProject: 'acme-doubletake', accessTeam: 'acme', ...extra }));
  return { settings, store, pause: async () => {}, github: github('demo', fake.fetcher) };
}
