import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appFrom, type StartApp } from '../app/start.ts';

export const fixture = (name: string): string => fileURLToPath(new URL(name, import.meta.url));

export function recordingAt(port: number) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-record-'));
  process.on('exit', () => { fs.rmSync(out, { recursive: true, force: true }); });
  const app = (branch: string, start = 'node server.ts'): StartApp =>
    appFrom({ directory: fixture(branch), build: null, start, port, ready: { path: '/', loginAllowed: false }, buildTimeout: 5000, startTimeout: 10_000 });
  return { out, app, defaults: { sha: 'a'.repeat(40), baseSha: 'b'.repeat(40), preview: null, base: app('base'), pr: app('pr'), setup: null, pages: [], out } };
}
