import { z } from 'zod';
import type { ListingStore } from '../server/push.ts';
import type { Cloudflare } from './api.ts';

const PENDING_ID = 'NEW-NAMESPACE-ID';

const namespaces = z.array(z.object({ id: z.string(), title: z.string() }));
const created = z.object({ id: z.string() });
const keyNames = z.array(z.object({ name: z.string() }));

const storeTitle = (project: string): string => `${project}-store`;
const root = ({ account }: Cloudflare): string => `/accounts/${account}/storage/kv/namespaces`;

export async function findStore(api: Cloudflare, project: string): Promise<string | null> {
  const listed = namespaces.parse((await api.read(`${root(api)}?per_page=100`)) ?? []);
  return listed.find(({ title }) => title === storeTitle(project))?.id ?? null;
}

export async function makeStore(api: Cloudflare, project: string): Promise<string> {
  const made = await api.write({ method: 'POST', path: root(api), body: { title: storeTitle(project) } });
  return created.safeParse(made).data?.id ?? PENDING_ID;
}

export function remoteStore(api: Cloudflare, id: string): ListingStore {
  const base = `${root(api)}/${id}`;
  const at = (key: string): string => `${base}/values/${encodeURIComponent(key)}`;
  const get = (key: string): Promise<string | null> => (id === PENDING_ID ? Promise.resolve(null) : api.readText(at(key)));
  return {
    get,
    put: async (key, value) => { await api.write({ method: 'PUT', path: at(key), body: value, shown: '<value>' }); },
    delete: async (key) => { await api.write({ method: 'DELETE', path: at(key), body: null }); },
    list: async (prefix) => {
      const keys = keyNames.parse((await api.read(`${base}/keys?prefix=${encodeURIComponent(prefix)}`)) ?? []);
      return Promise.all(keys.map(async ({ name }) => ({ key: name, value: await get(name) })));
    },
  };
}
