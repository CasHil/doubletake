import { createServer, type Server } from 'node:http';
import { text } from 'node:stream/consumers';
import { z } from 'zod';

const bodies = z.record(z.string(), z.unknown());
type Saved = Record<string, unknown>;

export interface FakeCloudflare {
  base: string;
  calls: string[];
  bodies: Saved[];
  values: Map<string, string>;
  records: Saved[];
  server: Server;
}

interface Reply {
  status: number;
  body: unknown;
}

const ok = (result: unknown): Reply => ({ status: 200, body: { success: true, errors: [], result } });
const missing: Reply = { status: 404, body: { success: false, errors: [{ message: 'not found' }] } };

export async function fakeCloudflare({ zone = 'example.com', token = 'cf-token' } = {}): Promise<FakeCloudflare> {
  const lists = new Map<string, Saved[]>();
  const fake = { calls: [], bodies: [], values: new Map<string, string>(), records: [] } satisfies Omit<FakeCloudflare, 'base' | 'server'>;
  const state: Omit<FakeCloudflare, 'base' | 'server'> = fake;
  lists.set('/zones/z1/dns_records', state.records);
  const listAt = (path: string): Saved[] => lists.get(path) ?? lists.set(path, []).get(path) ?? [];

  const save = (path: string, sent: Saved): Reply => {
    const saved = { ...sent, id: `id-${listAt(path).length + 1}`, aud: `aud-of-${String(sent['name'])}`, subdomain: `${String(sent['name'])}.pages.dev` };
    listAt(path).push(saved);
    return ok(saved);
  };
  const value = (method: string, key: string, sent: string): Reply | string => {
    if (method === 'PUT') state.values.set(key, sent);
    if (method === 'DELETE') state.values.delete(key);
    return method === 'GET' ? (state.values.get(key) ?? missing) : ok(null);
  };
  const read = (path: string, query: URLSearchParams): Reply => {
    if (path === '/zones') return ok(query.get('name') === zone ? [{ id: 'z1' }] : []);
    if (path.endsWith('/dns_records')) return ok(state.records.filter((record) => (record['name'] ?? query.get('name')) === query.get('name')));
    if (path.endsWith('/keys')) return ok([...state.values.keys()].filter((key) => key.startsWith(query.get('prefix') ?? '')).map((name) => ({ name })));
    const project = /^(.*\/pages\/projects)\/([^/]+)$/.exec(path);
    if (!project) return ok(listAt(path));
    const found = listAt(project[1] ?? '').find(({ name }) => name === project[2]);
    return found ? ok(found) : missing;
  };
  const update = (path: string, sent: Saved): Reply => {
    const [, list = '', id = ''] = /^(.*)\/([^/]+)$/.exec(path) ?? [];
    const found = listAt(list).find((one) => one['id'] === id);
    return found ? ok(Object.assign(found, sent)) : missing;
  };
  const remove = (path: string): Reply => {
    const [, list = '', id = ''] = /^(.*)\/([^/]+)$/.exec(path) ?? [];
    const at = listAt(list).findIndex((one) => one['id'] === id || one['name'] === id);
    if (at < 0) return missing;
    listAt(list).splice(at, 1);
    return ok(null);
  };
  const answer = (method: string, url: URL, sent: string): Reply | string => {
    const path = decodeURIComponent(url.pathname);
    const key = path.split('/values/')[1];
    if (key !== undefined) return value(method, key, sent);
    if (method === 'GET') return read(path, url.searchParams);
    if (method === 'DELETE') return remove(path);
    const body = bodies.parse(JSON.parse(sent));
    state.bodies.push(body);
    return method === 'POST' ? save(path, body) : update(path, body);
  };
  const server = createServer((request, response) => void text(request).then((sent) => {
    const method = request.method ?? 'GET';
    const url = new URL(request.url ?? '/', 'http://localhost');
    state.calls.push(`${method} ${decodeURIComponent(url.pathname)}`);
    const reply = request.headers.authorization === `Bearer ${token}` ? answer(method, url, sent) : { status: 403, body: { success: false, errors: [{ message: 'Authentication error' }] } };
    if (typeof reply === 'string') response.end(reply);
    else response.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body));
  }));
  await new Promise<void>((ready) => { server.listen(0, '127.0.0.1', ready); });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return { ...state, base: `http://127.0.0.1:${port}`, server };
}
