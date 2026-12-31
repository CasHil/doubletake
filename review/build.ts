import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const HERE = import.meta.dirname;
const APP = join(HERE, 'app');
const TARGET = ['es2024', 'safari17.5', 'chrome123', 'firefox122'];
const SCRIPTS = [
  { entry: 'main.ts', format: 'esm' },
  { entry: 'boot.ts', format: 'iife' },
  { entry: 'sw/sw.ts', format: 'iife' },
] as const;

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const inHtml = (text: string): string => text.replace(/[&<>"']/g, (ch) => ENTITIES[ch] ?? ch);
const read = (file: string): string => readFileSync(file, 'utf8');
const inJson = (text: string): string => JSON.stringify(text).slice(1, -1);

const fill = (template: string, values: Record<string, string>): string => template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? '');

export async function buildSite(title: string, out: string): Promise<string> {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(APP, 'icons'), join(out, 'icons'), { recursive: true });
  cpSync(join(APP, 'style.css'), join(out, 'style.css'));
  await Promise.all(SCRIPTS.map(({ entry, format }) => build({ entryPoints: [join(APP, entry)], outdir: out, entryNames: '[name]', bundle: true, minify: true, format, target: TARGET, logLevel: 'warning' })));
  const html = read(join(APP, 'index.html'));
  const manifest = read(join(APP, 'manifest.webmanifest'));
  const parts = [title, html, manifest, ...['main.js', 'sw.js', 'boot.js', 'style.css'].map((file) => read(join(out, file)))];
  const id = createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 12);
  writeFileSync(join(out, 'index.html'), fill(html, { title: inHtml(title), build: id }));
  writeFileSync(join(out, 'manifest.webmanifest'), fill(manifest, { title: inJson(title) }));
  return id;
}

export async function buildWorker(out: string): Promise<void> {
  await build({ entryPoints: [join(HERE, 'server', 'worker.ts')], outfile: join(out, '_worker.js'), bundle: true, conditions: ['workerd', 'worker'], format: 'esm', target: 'es2024', logLevel: 'warning' });
}
