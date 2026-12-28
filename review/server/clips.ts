import { clipsRef } from '../../format/clips.ts';
import { shows } from '../settings.ts';
import type { App } from './feed.ts';

const TYPES: Record<string, string> = {
  gif: 'image/gif',
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webm: 'video/webm',
  mp4: 'video/mp4',
};
const CLIP = /^\/clips\/([\w-]+\/[\w.-]+)\/(pr-(\d+)\/[0-9a-f]{7})\/([\w-][\w.-]*\.(\w+))$/;
const MAX_BYTES = 25 * 1024 * 1024;

const refuse = (text: string, status: number): Response => new Response(text, { status });

interface Span {
  from: number;
  to: number;
}

function spanOf(range: string, size: number): Span | null {
  const [, first = '', last = ''] = /^bytes=(\d*)-(\d*)$/.exec(range) ?? [];
  if (!first && !last) return null;
  const from = first ? Number(first) : Math.max(0, size - Number(last));
  const to = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return from <= to ? { from, to } : null;
}

function partOf(bytes: ArrayBuffer, range: string | null, headers: Record<string, string>): Response {
  if (!range) return new Response(bytes, { headers });
  const span = spanOf(range, bytes.byteLength);
  if (!span) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${bytes.byteLength}` } });
  const { from, to } = span;
  return new Response(bytes.slice(from, to + 1), { status: 206, headers: { ...headers, 'content-range': `bytes ${from}-${to}/${bytes.byteLength}` } });
}

interface Located {
  repo: string;
  path: string;
  ref: string;
  type: string;
}

function locate({ settings }: App, path: string): Located | null {
  const [, repo = '', folder = '', number = '', file = '', extension = ''] = CLIP.exec(path) ?? [];
  const type = TYPES[extension];
  return type && shows(settings, repo) ? { repo, path: `${folder}/${file}`, ref: clipsRef(Number(number)), type } : null;
}

export async function clip(app: App, path: string, range: string | null): Promise<Response> {
  const wanted = locate(app, path);
  if (!wanted) return refuse('No such clip.', 404);
  const found = await app.github.file(wanted.repo, wanted.path, wanted.ref);
  if (!found.ok) return refuse('No such clip.', found.status === 404 ? 404 : 502);
  if (Number(found.headers.get('content-length')) > MAX_BYTES) return refuse('This clip is too large to show.', 502);
  return partOf(await found.arrayBuffer(), range, {
    'content-type': wanted.type,
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=3600',
  });
}
