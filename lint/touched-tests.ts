import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

export type Imports = Record<string, string[]>;

const MINUTE = 60_000;

const isCode = (file: string): boolean => file.endsWith('.ts');

export function namedIn(file: string): string[] {
  const names = [...fs.readFileSync(file, 'utf8').matchAll(/['"`]([\w./-]+\.\w+)['"`]/g)].map(([, name = '']) => name);
  const places = names.flatMap((name) => [path.join(path.dirname(file), name), path.normalize(name)]);
  return [...new Set(places)].filter((place) => place !== file && fs.existsSync(place));
}

export async function importsOf(tests: string[]): Promise<Imports> {
  const named = Object.fromEntries(tests.map((file) => [file, namedIn(file)]));
  const { metafile } = await build({
    entryPoints: [...new Set([...tests, ...Object.values(named).flat().filter(isCode)])],
    bundle: true, write: false, metafile: true, outdir: 'unused',
    packages: 'external', platform: 'node', format: 'esm', logLevel: 'error',
  });
  return Object.fromEntries(Object.entries(metafile.inputs).map(([file, { imports }]) =>
    [file, [...imports.filter(({ external }) => !external).map((found) => found.path), ...named[file] ?? []]]));
}

export function stepsTo(file: string, imports: Imports): Map<string, number> {
  const steps = new Map([[file, 0]]);
  for (const [from, step] of steps) for (const next of imports[from] ?? []) if (!steps.has(next)) steps.set(next, step + 1);
  return steps;
}

export function touchedTests(changed: string[], imports: Imports, tests: string[]): string[] {
  const nearest = tests.map((file) => {
    const steps = stepsTo(file, imports);
    return { file, step: Math.min(...changed.map((change) => steps.get(change) ?? Infinity)) };
  });
  return nearest.filter(({ step }) => step < Infinity).toSorted((a, b) => a.step - b.step).map(({ file }) => file);
}

export interface Outcome {
  passed: string[];
  failed: string[];
  unfinished: string[];
}

export async function runFor(time: number, files: string[], say: (text: string) => void): Promise<Outcome> {
  const outcome: Outcome = { passed: [], failed: [], unfinished: [] };
  const timeIsUp = AbortSignal.timeout(time);
  const waiting = [...files];

  async function runNext(): Promise<void> {
    const file = waiting.shift();
    if (file === undefined) return;
    if (timeIsUp.aborted) outcome.unfinished.push(file);
    else await runOne(file);
    await runNext();
  }

  async function runOne(file: string): Promise<void> {
    const child = spawn(process.execPath, [file], { stdio: ['ignore', 'pipe', 'pipe'] });
    const stop = (): void => {
      child.kill('SIGKILL');
      child.stdout.destroy();
      child.stderr.destroy();
    };
    timeIsUp.addEventListener('abort', stop);
    const said: string[] = [];
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (part: Buffer) => said.push(part.toString()));
    await once(child, 'close');
    timeIsUp.removeEventListener('abort', stop);
    if (child.exitCode === 0) outcome.passed.push(file);
    else if (timeIsUp.aborted) outcome.unfinished.push(file);
    else {
      outcome.failed.push(file);
      say(`${file}\n${said.join('')}`);
    }
  }

  await Promise.all(Array.from({ length: os.availableParallelism() }, runNext));
  return outcome;
}

const lines = (...args: string[]): string[] =>
  execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter((line) => line !== '');

async function main(): Promise<void> {
  const base = lines('merge-base', 'origin/main', 'HEAD').join('');
  const added = lines('ls-files', '--others', '--exclude-standard');
  const changed = [...lines('diff', '--name-only', base), ...added];
  const all = [...lines('ls-files'), ...added].filter((file) => file.endsWith('.test.ts') && fs.existsSync(file));
  const touched = touchedTests(changed, await importsOf(all), all);
  const { passed, failed, unfinished } = await runFor(MINUTE, touched, console.log);

  console.log(`${changed.length} changed files touch ${touched.length} of ${all.length} test files: ${passed.length} passed, ${failed.length} failed.`);
  if (failed.length > 0) console.log(`Failed:\n  ${failed.join('\n  ')}`);
  if (unfinished.length > 0) console.log(`Not finished within a minute, so only GitHub tells:\n  ${unfinished.join('\n  ')}`);
  process.exitCode = failed.length > 0 ? 1 : 0;
}

if (import.meta.main) await main();
