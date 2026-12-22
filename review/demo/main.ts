import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { buildSite } from '../build.ts';
import { newVapidKeys, VAPID_PUBLIC } from '../server/push.ts';
import { handle, secured } from '../server/routes.ts';
import { appOn, memoryStore } from './app.ts';
import { fakeGitHub } from './github.ts';
import { samplePrs, WITHOUT_DOUBLETAKE } from './sample.ts';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const sampleClip = async (name: string): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await readFile(join(import.meta.dirname, 'clips', name)));
const notFound = (): Response => new Response('Not found.', { status: 404 });

function filesIn(folder: string): (path: string) => Promise<Response> {
  return async (path) => {
    const name = path === '/' ? '/index.html' : path;
    const type = TYPES[extname(name)];
    if (!type || name.includes('..')) return notFound();
    return readFile(join(folder, name)).then((bytes) => new Response(new Uint8Array(bytes), { headers: { 'content-type': type } }), notFound);
  };
}

async function requestFrom(incoming: IncomingMessage): Promise<Request> {
  const method = incoming.method ?? 'GET';
  const range = incoming.headers.range;
  const body = method === 'POST' ? new Uint8Array(await buffer(incoming)) : null;
  return new Request(`http://localhost${incoming.url ?? '/'}`, { method, body, headers: range ? { range } : {} });
}

async function reply(outgoing: ServerResponse, response: Response): Promise<void> {
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(new Uint8Array(await response.arrayBuffer()));
}

export async function startDemo(port: number): Promise<Server> {
  const out = join(tmpdir(), `doubletake-demo-${process.pid}`);
  const build = await buildSite('Doubletake', out);
  const file = filesIn(out);
  const { publicKey } = await newVapidKeys();
  const app = appOn(fakeGitHub({ prs: samplePrs(), withoutDoubletake: WITHOUT_DOUBLETAKE, clip: sampleClip }), {}, memoryStore(new Map([[VAPID_PUBLIC, publicKey]])));
  const answer = async (incoming: IncomingMessage): Promise<Response> => {
    const request = await requestFrom(incoming);
    return secured((await handle(request, app, build)) ?? (await file(new URL(request.url).pathname)));
  };
  const server = createServer((incoming, outgoing) => void answer(incoming).then((response) => reply(outgoing, response)));
  await new Promise<void>((ready) => { server.listen(port, '127.0.0.1', ready); });
  return server;
}

if (import.meta.main) {
  const port = Number(process.env['PORT'] ?? 4173);
  await startDemo(port);
  console.log(`Demo with sample pull requests: http://localhost:${port}`);
}
