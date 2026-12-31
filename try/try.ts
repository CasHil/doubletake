import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { rmSync } from 'node:fs';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { withBrowser } from '../action/browser/launch.ts';
import { pagesFrom } from '../action/compare/pages.ts';
import { recordVersions } from '../action/record-versions.ts';
import { record } from '../action/record.ts';
import { readRecordSettings, setupFile, startFor, type RecordSettings } from '../action/settings.ts';
import { parseCriteria } from '../format/criteria.ts';
import { parseVersions } from '../format/versions.ts';
import { PLAYWRIGHT_VERSION } from '../keep/browser.ts';
import { originOf } from '../keep/choice.ts';
import { exitCodeOf, reportOf, versionsExitCode, versionsReport } from './report.ts';
import { checkOutBoth, rootOf } from './repository.ts';
import { findWorkflow, type Workflow } from './workflow.ts';

const TO_PLAY = ['working-directory', 'setup', 'pages'];
const TO_START = ['base-url', 'build', 'port', 'ready-path', 'build-timeout', 'start-timeout'];
const PORT_ON_GITHUB = 4173;
const GET_FFMPEG = `Install one that has it:
  On a Mac:            brew install ffmpeg-full
                       export PATH="$(brew --prefix ffmpeg-full)/bin:$PATH"
  On Ubuntu or Debian: sudo apt install ffmpeg`;
const DEFAULTS = { 'ready-path': '/', 'build-timeout': '600', 'start-timeout': '60' };

export type Asked = { body: string } & Partial<Record<'build' | 'start' | 'app' | 'old-app' | 'base' | 'out', string | undefined>>;

async function listenOn(port: number): Promise<number | null> {
  const server = net.createServer().listen(port);
  const listens = await once(server, 'listening').then(() => true, () => false);
  const address = server.address();
  server.close();
  return listens && typeof address === 'object' ? (address?.port ?? null) : null;
}

async function answersOn(port: number): Promise<boolean> {
  const socket = net.connect({ port, host: 'localhost' });
  const answers = await once(socket, 'connect').then(() => true, () => false);
  socket.destroy();
  return answers;
}

async function freePort(): Promise<number> {
  const usual = (await answersOn(PORT_ON_GITHUB)) ? null : await listenOn(PORT_ON_GITHUB);
  if (usual !== null) return usual;
  const other = await listenOn(0);
  if (other === null) throw new Error('Found no free port to start your app on.');
  console.log(`Port ${PORT_ON_GITHUB} is taken, so your app starts on ${other}. If it has to know its own address, free ${PORT_ON_GITHUB} first.`);
  return other;
}

function checkBody(body: string): void {
  const asked = parseVersions(body);
  const { criteria, problems } = asked ?? parseCriteria(body);
  const unreadable = criteria.flatMap(({ error }, i) => (error === null ? [] : [`${asked ? 'Version' : 'Criterion'} ${i + 1}: ${error}`]));
  if (problems.length + unreadable.length > 0) throw new Error([...problems, ...unreadable].join('\n'));
}

async function checkTools(): Promise<void> {
  const encoders = await promisify(execFile)('ffmpeg', ['-hide_banner', '-encoders']).then(({ stdout }) => stdout, () => null);
  if (encoders === null) throw new Error(`ffmpeg is missing. It makes the clips, and needs WebP for that. ${GET_FFMPEG}`);
  if (!encoders.includes('libwebp_anim')) throw new Error(`This ffmpeg can't make animated WebP pictures. ${GET_FFMPEG}`);
  await withBrowser(() => Promise.resolve()).catch((error: unknown) => {
    throw new Error(`The browser didn't start. Install it with: npx playwright@${PLAYWRIGHT_VERSION} install chromium`, { cause: error });
  });
}

type Inputs = Record<string, string | undefined>;

const runsAlready = (inputs: Inputs): boolean => inputs['pr-url'] !== undefined && inputs['base-url'] !== undefined;

function mustStart(inputs: Inputs, workflow: Workflow | null): void {
  if (inputs['start'] !== undefined || runsAlready(inputs)) return;
  const why = workflow === null ? '' : `, because "start" isn't in ${workflow.file} or only has a value on GitHub`;
  throw new Error(`Doubletake doesn't know how to start your app${why}. Say how:\n  npx @cashil/doubletake try --build 'npm ci && npm run build' --start 'npm run preview -- --port "$PORT"'`);
}

const variableOf = (input: string): string => `DOUBLETAKE_${input.toUpperCase().replaceAll('-', '_')}`;

function mustKnow(inputs: Inputs, { file, onlyOnGitHub }: Workflow): void {
  const needed = runsAlready(inputs) ? TO_PLAY : [...TO_PLAY, ...TO_START];
  const missing = onlyOnGitHub.inputs.filter((name) => needed.includes(name) && inputs[name] === undefined);
  if (missing.length === 0) return;
  throw new Error(`Only GitHub knows what ${missing.map((name) => `"${name}"`).join(', ')} is in ${file}. Say it here first:\n${missing.map((name) => `  export ${variableOf(name)}='...'`).join('\n')}`);
}

function inputsFor({ build, start, app, 'old-app': oldApp }: Asked, workflow: Workflow | null): Inputs {
  const known: Inputs = { ...workflow?.inputs };
  for (const name of workflow?.onlyOnGitHub.inputs ?? []) known[name] = process.env[variableOf(name)];
  const inputs: Inputs = {
    ...known,
    build: build ?? known['build'],
    start: start ?? known['start'],
    'pr-url': app === undefined ? undefined : originOf('--app', app),
    'base-url': oldApp === undefined ? known['base-url'] : originOf('--old-app', oldApp),
  };
  mustStart(inputs, workflow);
  if (workflow !== null) mustKnow(inputs, workflow);
  return inputs;
}

async function settingsFor(inputs: Inputs, folders: { checkouts: string; out: string }): Promise<RecordSettings> {
  const port = inputs['port'] ?? String(runsAlready(inputs) ? PORT_ON_GITHUB : await freePort());
  const named: Inputs = {};
  for (const [name, value] of Object.entries({ ...inputs, port })) named[variableOf(name)] = value;
  for (const [name, value] of Object.entries(DEFAULTS)) named[variableOf(name)] ??= value;
  return readRecordSettings({ ...named, DOUBLETAKE_CHECKOUTS: folders.checkouts, DOUBLETAKE_OUT: folders.out });
}

function withoutAddress(workflow: Workflow): Workflow {
  const { 'base-url': _address, ...inputs } = workflow.inputs;
  const { onlyOnGitHub } = workflow;
  return { ...workflow, inputs, onlyOnGitHub: { ...onlyOnGitHub, inputs: onlyOnGitHub.inputs.filter((name) => name !== 'base-url') } };
}

async function workflowFor(root: string, { base, 'old-app': oldApp }: Asked): Promise<Workflow | null> {
  const workflow = await findWorkflow(root);
  return workflow === null || (base === undefined && oldApp === undefined) ? workflow : withoutAddress(workflow);
}

function sayWhatBeforeIs(address: string | undefined, { 'old-app': oldApp }: Asked): void {
  if (address === undefined || oldApp !== undefined) return;
  console.log(`"Before" is ${address}, the "base-url" in your workflow. To build the commit where your branch began instead, pass --base with the name of your main branch.`);
}

function useEnvironment({ file, env, onlyOnGitHub }: Workflow): void {
  console.log(`Using the settings in ${file}.`);
  for (const [name, value] of Object.entries(env)) process.env[name] ??= value;
  const missing = onlyOnGitHub.env.filter((name) => process.env[name] === undefined);
  if (missing.length > 0) console.log(`GitHub also sets ${missing.join(', ')} there. If your app needs that, set it here first.`);
}

const temporary = async (name: string): Promise<string> => fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), `doubletake-${name}-`)));

export async function tryChange(asked: Asked): Promise<{ report: string; exitCode: number }> {
  checkBody(asked.body);
  const root = await rootOf('.');
  const workflow = await workflowFor(root, asked);
  const inputs = inputsFor(asked, workflow);
  await checkTools();
  if (workflow !== null) useEnvironment(workflow);
  sayWhatBeforeIs(inputs['base-url'], asked);
  const checkouts = await temporary('checkouts');
  process.on('exit', () => { rmSync(checkouts, { recursive: true, force: true }); });
  const { before, after } = await checkOutBoth(root, { checkouts, base: asked.base });
  const out = asked.out === undefined ? await temporary('clips') : path.resolve(asked.out);
  const settings = await settingsFor(inputs, { checkouts, out });
  const recording = {
    sha: after,
    baseSha: before,
    preview: null,
    base: startFor('base', settings),
    pr: startFor('pr', settings),
    setup: setupFile(settings),
    out,
  };
  const versions = parseVersions(asked.body);
  if (versions) {
    const filmed = await recordVersions({ ...recording, asked: versions });
    return { report: versionsReport(filmed, out), exitCode: versionsExitCode(filmed) };
  }
  const recorded = await record({ ...recording, body: asked.body, pages: pagesFrom(settings.DOUBLETAKE_PAGES) });
  return { report: reportOf(recorded, out), exitCode: exitCodeOf(recorded) };
}
