import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

export type Imports = Record<string, string[]>;

const MINUTE = 60_000;

const lines = (command: string, ...args: string[]): string[] =>
  execFileSync(command, args, { encoding: 'utf8' }).split('\n').filter((line) => line !== '');

const isCode = (file: string): boolean => /\.tsx?$/.test(file);

export function namedIn(file: string, code: string, files: string[]): string[] {
  const names = [...code.matchAll(/(?:['"`]|\}\/)([\w./-]+\.\w+)['"`]/g)].map(([, name = '']) => path.normalize(name));
  const beside = new Set(names.map((name) => path.join(path.dirname(file), name)));
  const below = path.dirname(file) === '.' ? '' : `${path.dirname(file)}/`;
  return files.filter((other) => other !== file && (names.includes(other) || beside.has(other)
    || (other.startsWith(below) && names.some((name) => other.endsWith(`/${name}`)))));
}

export async function importsOf(files: string[]): Promise<Imports> {
  const code = files.filter(isCode);
  const { metafile } = await build({
    entryPoints: code,
    bundle: true, write: false, metafile: true, outdir: 'unused',
    packages: 'external', platform: 'node', format: 'esm', logLevel: 'error',
  });
  const imported = (file: string): string[] =>
    metafile.inputs[file]?.imports.filter(({ external }) => !external).map((found) => found.path) ?? [];
  return Object.fromEntries(code.map((file) => [file, [...imported(file), ...namedIn(file, fs.readFileSync(file, 'utf8'), files)]]));
}

export function reachedFrom(file: string, imports: Imports): Set<string> {
  const reached = new Set([file]);
  for (const from of reached) for (const next of imports[from] ?? []) reached.add(next);
  return reached;
}

export function touchedTests(changed: string[], imports: Imports, tests: string[]): string[] {
  return tests
    .map((file) => ({ file, reached: reachedFrom(file, imports) }))
    .filter(({ reached }) => changed.some((change) => reached.has(change)))
    .toSorted((a, b) => a.reached.size - b.reached.size)
    .map(({ file }) => file);
}

export interface Outcome {
  passed: string[];
  failed: string[];
  unfinished: string[];
}

function startedBy(first: number): number[] {
  const processes = lines('ps', '-A', '-o', 'pid=,ppid=').map((line) => line.trim().split(/\s+/).map(Number));
  const found = new Set([first]);
  for (const parent of found) for (const [pid = 0, ppid] of processes) if (ppid === parent) found.add(pid);
  return [...found];
}

function kill(pid: number): void {
  try {
    process.kill(pid, 'SIGKILL');
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) throw error;
  }
}

export async function runFor(time: number, files: string[], say: (text: string) => void): Promise<Outcome> {
  const outcome: Outcome = { passed: [], failed: [], unfinished: [] };
  const timeIsUp = AbortSignal.timeout(time);
  const waiting = [...files];
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'touched-tests-'));

  async function runNext(): Promise<void> {
    const file = waiting.shift();
    if (file === undefined) return;
    if (timeIsUp.aborted) outcome.unfinished.push(file);
    else await runOne(file);
    await runNext();
  }

  async function runOne(file: string): Promise<void> {
    const child = spawn(process.execPath, [file], { env: { ...process.env, TMPDIR: scratch }, stdio: ['ignore', 'pipe', 'pipe'] });
    const stop = (): void => {
      if (child.pid !== undefined && child.exitCode === null) startedBy(child.pid).forEach(kill);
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
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 10 });
  return outcome;
}

async function main(): Promise<void> {
  const base = lines('git', 'merge-base', 'origin/main', 'HEAD').join('');
  const added = lines('git', 'ls-files', '--others', '--exclude-standard');
  const changed = [...lines('git', 'diff', '--name-only', base), ...added];
  const files = [...lines('git', 'ls-files'), ...added].filter((file) => fs.existsSync(file));
  const all = files.filter((file) => file.endsWith('.test.ts'));
  const imports = await importsOf(files);
  const touched = touchedTests(changed, imports, all);
  const untested = changed.filter((file) => touchedTests([file], imports, all).length === 0);
  const { passed, failed, unfinished } = await runFor(MINUTE, touched, console.log);

  console.log(`${changed.length} changed files touch ${touched.length} of ${all.length} test files: ${passed.length} passed, ${failed.length} failed.`);
  if (untested.length > 0) console.log(`No test found that uses these, so only GitHub tells:\n  ${untested.join('\n  ')}`);
  if (failed.length > 0) console.log(`Failed:\n  ${failed.join('\n  ')}`);
  if (unfinished.length > 0) console.log(`Not finished within a minute, so only GitHub tells:\n  ${unfinished.join('\n  ')}`);
  process.exitCode = failed.length > 0 ? 1 : 0;
}

if (import.meta.main) await main();
