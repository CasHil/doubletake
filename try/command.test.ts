import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const MAIN = fileURLToPath(new URL('../keep/main.ts', import.meta.url));
const DEMO = fileURLToPath(new URL('../demo', import.meta.url));
const WORKFLOW = `on: pull_request
jobs:
  doubletake:
    env:
      ADDRESS: http://localhost:4173
      API_KEY: \${{ secrets.API_KEY }}
    steps:
      - uses: actions/setup-node@v7
      - uses: CasHil/doubletake/action@v0.4.0
        with:
          pr-url: https://pr-\${{ github.event.pull_request.number }}.example.com
          start: test "$ADDRESS" = "http://localhost:$PORT" && node server.ts
`;

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-try-'));
process.on('exit', () => { fs.rmSync(temporary, { recursive: true, force: true }); });

const criterion = (steps: string): string => `## Criteria\n\n1. **The bill still shows the total**\n   Given / (kept)\n   - ${steps}\n`;

function bill(workflow: string | null): string {
  const folder = fs.mkdtempSync(path.join(temporary, 'app-'));
  fs.cpSync(path.join(DEMO, 'app'), folder, { recursive: true });
  fs.rmSync(path.join(folder, '.github'), { recursive: true, force: true });
  if (workflow !== null) {
    fs.mkdirSync(path.join(folder, '.github/workflows'), { recursive: true });
    fs.writeFileSync(path.join(folder, '.github/workflows/proof.yml'), workflow);
  }
  const git = (...args: string[]): Buffer => execFileSync('git', ['-c', 'user.name=Ann', '-c', 'user.email=ann@example.com', ...args], { cwd: folder });
  git('init', '--quiet', '--initial-branch', 'main');
  git('add', '.');
  git('commit', '--quiet', '-m', 'Show the bill');
  fs.writeFileSync(path.join(folder, 'notes'), 'changed');
  return folder;
}

function play(folder: string, body: string, ...args: string[]): { status: number | null; stdout: string; stderr: string } {
  const file = path.join(fs.mkdtempSync(path.join(temporary, 'body-')), 'description.md');
  fs.writeFileSync(file, body);
  const { API_KEY: _key, ...env } = process.env;
  return spawnSync(process.execPath, [MAIN, 'try', '--body', file, ...args], { cwd: folder, env: { ...env, TMPDIR: temporary }, encoding: 'utf8', stdio: 'pipe', timeout: 180_000 });
}

await test('it plays a change that is not committed, with the settings of the workflow, and cleans up', () => {
  const folder = bill(WORKFLOW);
  const page = path.join(folder, 'page.ts');
  fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace('€${total}', '€20'));
  const out = path.join(temporary, 'clips');
  const { status, stdout } = play(folder, criterion('Then see "€80"'), '--out', out);
  assert.match(stdout, /Using the settings in \.github\/workflows\/proof\.yml\.\nGitHub also sets API_KEY there\./);
  assert.match(stdout, /0 of 1 criteria pass\.\n\n✗ 1\. The bill still shows the total: fail\n {3}.*Expected to see "€80".*\n {3}Clip: .*1-side-by-side\.webp/);
  assert.equal(status, 1);
  assert.ok(fs.statSync(path.join(out, '1-side-by-side.webp')).size > 0);
  assert.deepEqual(fs.readdirSync(temporary).filter((name) => name.startsWith('doubletake-checkouts-')), []);
});

for (const host of [undefined, 'localhost', '127.0.0.1']) {
  await test(`another port when the usual one is taken on ${host ?? 'every address'}, and it says so`, async () => {
    const taken = net.createServer().listen(4173, host);
    await once(taken, 'listening');
    const { stdout } = play(bill(null), criterion('Then see "€80"'), '--start', 'node server.ts');
    taken.close();
    assert.match(stdout, /^Port 4173 is taken, so your app starts on \d+\./);
    assert.match(stdout, /1 of 1 criteria pass\./);
  });
}

await test('"before" is the address in the workflow, and it says so, until --base asks for the commit', () => {
  const folder = bill(WORKFLOW.replace('start:', 'base-url: http://localhost:9\n          start:'));
  const live = play(folder, criterion('Then see "€80"'));
  assert.match(live.stdout, /\n"Before" is http:\/\/localhost:9, the "base-url" in your workflow\. .* pass --base /);
  const built = play(folder, criterion('Then see "€80"'), '--base', 'main');
  assert.doesNotMatch(built.stdout, /"Before" is/);
  assert.match(built.stdout, /1 of 1 criteria pass\./);
  const unknown = play(bill(WORKFLOW.replace('start:', 'base-url: ${{ vars.LIVE }}\n          start:')), criterion('Then see "€80"'), '--base', 'main');
  assert.match(unknown.stdout, /1 of 1 criteria pass\./);
});

await test('without an ffmpeg that writes WebP it says how to get one', () => {
  const tools = fs.mkdtempSync(path.join(temporary, 'tools-'));
  fs.writeFileSync(path.join(tools, 'ffmpeg'), '#!/bin/sh\necho libx264\n', { mode: 0o755 });
  const usual = process.env['PATH'];
  process.env['PATH'] = `${tools}:${usual}`;
  const { status, stderr } = play(bill(null), criterion('Then see "€80"'), '--start', 'x');
  process.env['PATH'] = usual;
  assert.match(stderr, /can't make animated WebP pictures[\s\S]*brew install ffmpeg-full/);
  assert.equal(status, 2);
});

await test('apps that already run need no port, build or start', async () => {
  const folder = bill(WORKFLOW.replace('start:', 'build: ${{ vars.BUILD }}\n          start:'));
  const app = spawn(process.execPath, ['server.ts'], { cwd: folder, env: { ...process.env, PORT: '4173' } });
  await once(app.stdout, 'data');
  const address = 'http://localhost:4173';
  const { stdout, status } = play(folder, criterion('Then see "€80"'), '--app', address, '--old-app', address);
  app.kill();
  assert.doesNotMatch(stdout, /is taken/);
  assert.equal(status, 0);
});

await test('an app that does not start is unchecked, never a pass', () => {
  const folder = bill(null);
  const { status, stdout } = play(folder, criterion('Then see "€80"'), '--start', 'test ! -f notes && node server.ts');
  assert.match(stdout, /\? 1\. .*: unchecked\n.*This branch couldn't run/);
  assert.equal(status, 2);
});

function stops(folder: string, body: string, message: RegExp, ...args: string[]): void {
  const { status, stderr } = play(folder, body, ...args);
  assert.match(stderr, message);
  assert.equal(status, 2);
}

await test('it stops before it builds anything when it cannot play', () => {
  const folder = bill(null);
  stops(folder, criterion('Then the total is there'), /^Criterion 1: /, '--start', 'exit 1');
  stops(folder, 'No criteria here', /No "## Criteria" section/, '--start', 'exit 1');
  stops(folder, criterion('Then see "€80"'), /doesn't know how to start your app\. Say how:/);
  stops(folder, criterion('Then see "€80"'), /--old-app needs a full address/, '--start', 'x', '--old-app', 'localhost');
  const build = WORKFLOW.replace('start:', 'build: ${{ vars.BUILD }}\n          pages: ${{ vars.PAGES }}\n          start:');
  stops(bill(build), '## Criteria\n\nNone: only tests', /Only GitHub knows what "build", "pages" is in .*\n {2}export DOUBLETAKE_BUILD='...'\n {2}export DOUBLETAKE_PAGES='...'/);
  stops(bill(build), criterion('Then see "€80"'), /Only GitHub knows what "pages" is/, '--build', 'true');
  stops(bill(WORKFLOW.replace('node server.ts', '${{ inputs.start }}')), criterion('Then see "€80"'), /"start" isn't in \.github\/workflows\/proof\.yml or only has a value on GitHub/);
});
