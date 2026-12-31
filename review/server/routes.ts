import { z } from 'zod';
import { LETTERS } from '../../format/versions.ts';
import type { Listing } from '../shared/card.ts';
import { clip } from './clips.ts';
import { cardFor, openPrs, type App } from './feed.ts';
import type { Outcome } from './github.ts';
import { merge } from './merge.ts';
import { subscribe, VAPID_PUBLIC } from './push.ts';
import { pick } from './pick.ts';
import { sendBack } from './sendback.ts';

const commit = { repo: z.string(), sha: z.string().min(1) };
const decision = z.discriminatedUnion('action', [
  z.object({ action: z.literal('merge'), base: z.string().min(1), seen: z.string(), ...commit }),
  z.object({ action: z.literal('sendback'), ...commit, reason: z.string().max(10_000) }),
  z.object({ action: z.literal('pick'), ...commit, letter: z.enum(LETTERS).nullable(), remark: z.string().max(5000) }),
]);

const CONTENT_POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: blob:", "media-src 'self'", "connect-src 'self'",
  "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

const says = (message: string, status: number): Response => Response.json({ ok: false, message }, { status });
const told = (outcome: Outcome): Response => Response.json(outcome, { status: outcome.ok ? 200 : 409 });
const bodyOf = (request: Request): Promise<unknown> => request.json().catch(() => null);

async function list(app: App, build: string): Promise<Response> {
  const answer: Listing = { build, prs: await openPrs(app) };
  return Response.json(answer);
}

async function show(app: App, repo: string, number: number): Promise<Response> {
  const card = await cardFor(app, { repo, number });
  return card ? Response.json(card) : says(`${repo}#${number} isn't open here.`, 404);
}

async function decide(app: App, number: number, request: Request): Promise<Response> {
  const { data } = decision.safeParse(await bodyOf(request));
  if (!data) return says('Not a merge or a send back.', 400);
  const target = { repo: data.repo, number, sha: data.sha };
  if (data.action === 'merge') return told(await merge(app, { ...target, base: data.base, seen: data.seen }));
  return told(data.action === 'pick' ? await pick(app, target, data) : await sendBack(app, target, data.reason));
}

async function pushKey({ store }: App): Promise<Response> {
  const key = await store.get(VAPID_PUBLIC);
  return key ? Response.json({ key }) : says('Notifications are not set up yet.', 503);
}

async function turnOnPush({ store }: App, request: Request): Promise<Response> {
  return (await subscribe(store, await bodyOf(request))) ? Response.json({ ok: true, message: 'This phone gets a notification when a PR is ready.' }) : says("Couldn't turn on notifications.", 400);
}

async function route(request: Request, app: App, build: string): Promise<Response | null> {
  const { pathname, searchParams } = new URL(request.url);
  const number = Number(/^\/api\/prs\/(\d+)$/.exec(pathname)?.[1]);
  const writes = request.method === 'POST';
  if (pathname.startsWith('/clips/')) return clip(app, pathname, request.headers.get('range'));
  if (pathname === '/api/push') return writes ? turnOnPush(app, request) : pushKey(app);
  if (pathname === '/api/prs') return list(app, build);
  if (number > 0) return writes ? decide(app, number, request) : show(app, searchParams.get('repo') ?? '', number);
  return pathname.startsWith('/api/') ? says('No such page.', 404) : null;
}

export async function handle(request: Request, app: App, build: string): Promise<Response | null> {
  return route(request, app, build).catch((error: unknown) => says(error instanceof Error ? error.message : 'Something went wrong.', 502));
}

export function secured(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('content-security-policy', CONTENT_POLICY);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('referrer-policy', 'no-referrer');
  headers.set('x-robots-tag', 'noindex');
  if (!headers.get('content-type')?.match(/^(image|video)\//)) headers.set('cache-control', 'no-cache');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
