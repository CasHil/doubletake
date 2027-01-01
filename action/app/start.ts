import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import { CouldNotRun, firstLine, messageOf } from '../errors.ts';

const POLL = 200;
const PROBE_TIMEOUT = 5000;
const STOP_TIMEOUT = 5000;
const URL_TIMEOUT = 30_000;
const LOGIN_NEEDED = [401, 403];

interface App {
  origin: string;
  stop: () => Promise<void>;
}

export type StartApp = () => Promise<App>;

interface Ready {
  path: string;
  loginAllowed: boolean;
  settings?: boolean;
}

export interface Commands {
  directory: string;
  build: string | null;
  start: string;
  port: number;
  ready: Ready;
  buildTimeout: number;
  startTimeout: number;
}

function hintWithout(problem: string, path: string): string {
  if (problem === 'it answered 404') return ` Does the page ${path} exist in the app?`;
  return problem.startsWith('it answered') ? '' : ' Is that the address of the app, and is it running?';
}

function hintFor(problem: string, path: string, port: number | null): string {
  if (problem === 'it answered 404') return ` If the app lives at another path than ${path}, such as /blog/, set "ready-path" to that.`;
  if (/ 40[13]$/.test(problem)) return ' If it needs a login, write a "setup" script, or set "ready-path" to a page without one.';
  const answered = problem.startsWith('it answered');
  if (port === null) return answered ? ' Look in the log of that deployment.' : ' Is that the address in "base-url" or "pr-url", and was it deployed by then?';
  return answered ? ' Look in the log for the error of the app.' : ` Does "start" make the app listen on $PORT, which is ${port}? The log may show another port, or why it didn't start.`;
}

const hintAt = (problem: string, { path, settings = true }: Ready, port: number | null): string => (settings ? hintFor(problem, path, port) : hintWithout(problem, path));

const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

async function probe(url: URL, ready: Ready): Promise<string | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT) });
    await response.body?.cancel();
    if (response.ok || (ready.loginAllowed && LOGIN_NEEDED.includes(response.status))) return null;
    return `it answered ${response.status}`;
  } catch (error) {
    return error instanceof Error && error.cause ? firstLine(error.cause) || 'no answer' : firstLine(error);
  }
}

interface Started {
  port: number;
  gone: () => string | null;
}

async function waitUntilReady(origin: string, ready: Ready, timeout: number, started: Started | null = null): Promise<void> {
  const url = new URL(ready.path, origin);
  const deadline = Date.now() + timeout;
  for (;;) {
    const problem = await probe(url, ready);
    const ended = started?.gone() ?? null;
    if (ended !== null) throw new CouldNotRun(ended);
    if (problem === null) return;
    if (Date.now() > deadline) throw new CouldNotRun(`The app at ${url.href} wasn't ready within ${timeout / 1000} seconds: ${problem}.${hintAt(problem, ready, started?.port ?? null)}`);
    await pause(POLL);
  }
}

export function appAt(address: string, ready: Ready, timeout = URL_TIMEOUT): StartApp {
  return async () => {
    if (!/^https?:\/\//.test(address) || !URL.canParse(address)) throw new CouldNotRun(`"${address}" isn't an http or https address.`);
    const { origin } = new URL(address);
    await waitUntilReady(origin, ready, timeout);
    return { origin, stop: () => Promise.resolve() };
  };
}

const run = (command: string, directory: string, port: number): ChildProcess =>
  spawn('bash', ['-eo', 'pipefail', '-c', command], {
    cwd: directory,
    env: { ...process.env, PORT: String(port) },
    detached: true,
    stdio: ['ignore', 'inherit', 'inherit'],
  });

const running = new Set<number>();
process.on('exit', () => { for (const group of running) signal(group, 'SIGKILL'); });

function signal(group: number, name: NodeJS.Signals | 0): boolean {
  try {
    return process.kill(-group, name);
  } catch {
    return false;
  }
}

async function stopGroup({ pid }: ChildProcess): Promise<void> {
  if (pid === undefined) return;
  signal(pid, 'SIGTERM');
  const deadline = Date.now() + STOP_TIMEOUT;
  while (signal(pid, 0) && Date.now() < deadline) await pause(50);
  signal(pid, 'SIGKILL');
  running.delete(pid);
}

function track(child: ChildProcess): () => string | null {
  let ended: string | null = null;
  if (child.pid !== undefined) running.add(child.pid);
  child.on('error', (error) => { ended = messageOf(error); });
  child.on('exit', (code, name) => { ended = code === null ? `was stopped by ${name}` : `exited with code ${code}`; });
  return () => ended;
}

async function build({ build: command, directory, port, buildTimeout }: Commands): Promise<void> {
  if (command === null) return;
  const child = run(command, directory, port);
  const ended = track(child);
  const deadline = Date.now() + buildTimeout;
  while (ended() === null && Date.now() < deadline) await pause(50);
  const outcome = ended() ?? `ran over ${buildTimeout / 1000} seconds`;
  await stopGroup(child);
  if (outcome !== 'exited with code 0') throw new CouldNotRun(`The build command ${outcome}. The log has its output.`);
}

const portTaken = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = net.connect({ port, host: 'localhost' });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => { resolve(false); });
  });

export function appFrom(commands: Commands): StartApp {
  const { directory, start, port, ready, startTimeout } = commands;
  return async () => {
    await build(commands);
    if (await portTaken(port)) throw new CouldNotRun(`Port ${port} is already in use, so the app can't be told apart from what is running there. Stop what started it, or set another "port".`);
    const child = run(start, directory, port);
    const ended = track(child);
    const origin = `http://localhost:${port}`;
    try {
      await waitUntilReady(origin, ready, startTimeout, {
        port,
        gone: () => {
          const reason = ended();
          return reason === null ? null : `The start command ${reason} before the app was ready. The log has its output.`;
        },
      });
    } catch (error) {
      await stopGroup(child);
      throw error;
    }
    return { origin, stop: () => stopGroup(child) };
  };
}
