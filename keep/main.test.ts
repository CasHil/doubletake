import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ownerIn } from './branch.ts';

const MAIN = fileURLToPath(new URL('main.ts', import.meta.url));
const BODY = '## Criteria\n\n1. **Search**\n   Given /\n   - Then see "Tea"\n2. **Pay**\n   Given /\n   - Then see "Paid"\n';
const pull = (number: number, state = 'open'): object => ({ number, title: 'Sell tea', state, body: BODY });

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-main-'));
process.on('exit', () => { fs.rmSync(temporary, { recursive: true, force: true }); });

type Run = (...args: string[]) => { status: number | null; stderr: string };

const FAKE_GH = `import fs from 'node:fs';
const [, , , , , address = '', ...fields] = process.argv;
const answers = JSON.parse(fs.readFileSync(new URL('answers.json', import.meta.url), 'utf8'));
const answer = answers[[address, ...fields.filter((field) => field !== '-f')].join(' ')] ?? (fields.length > 0 ? [] : null);
if (answer === null) { console.error('gh: Not Found (HTTP 404)'); process.exit(1); }
console.log(JSON.stringify(answer));
`;

function checkout(git: string[], answers: Record<string, unknown>): Run {
  const folder = fs.mkdtempSync(path.join(temporary, 'app-'));
  fs.writeFileSync(path.join(folder, 'answers.json'), JSON.stringify(answers));
  fs.writeFileSync(path.join(folder, 'gh.ts'), FAKE_GH);
  fs.writeFileSync(path.join(folder, 'gh'), `#!/bin/sh\nexec '${process.execPath}' '${folder}/gh.ts' "$@"\n`, { mode: 0o755 });
  for (const line of ['init -q -b fix', ...git]) execFileSync('git', line.split(' '), { cwd: folder });
  const PATH = `${folder}${path.delimiter}${process.env['PATH'] ?? ''}`;
  return (...args) => spawnSync(process.execPath, [MAIN, 'to-playwright', ...args], { cwd: folder, env: { ...process.env, PATH }, encoding: 'utf8', stdio: 'pipe', timeout: 30_000 });
}

const ORIGIN = 'remote add origin git@github.com:me/app.git';
const FORK = 'remote add origin https://github.com/contrib/app.git';
const MINE = { 'repos/{owner}/{repo}': { full_name: 'me/app' } };

function uses(number: number, run: Run, ...args: string[]): void {
  const { status, stderr } = run(...args);
  assert.equal(status, 1);
  assert.match(stderr, new RegExp(`^Using pull request ${number}: Sell tea\n\n--check is missing[\\s\\S]*1\\. Search`));
}

await test('it takes the open pull request of this branch, or else the last one, and never waits for an answer', () => {
  uses(12, checkout([ORIGIN], { ...MINE, 'repos/me/app/pulls head=me:fix state=all': [pull(13, 'closed'), pull(12)] }));
  uses(13, checkout([ORIGIN], { ...MINE, 'repos/me/app/pulls head=me:fix state=all': [pull(13, 'closed'), pull(11, 'closed')] }));
});

await test('it finds the pull request of a branch in a fork', () => {
  const answers = { 'repos/me/app/pulls head=contrib:fix state=all': [pull(12)], 'repos/me/app/pulls/12': pull(12) };
  uses(12, checkout([FORK, 'remote add upstream https://github.com/me/app.git'], { ...MINE, ...answers }));
  const onlyFork = checkout([FORK], { 'repos/{owner}/{repo}': { full_name: 'contrib/app', parent: { full_name: 'me/app' } }, ...answers });
  uses(12, onlyFork);
  uses(12, onlyFork, '--pr', '12');
});

await test('a branch from `gh pr checkout` can have another name than in the fork', () => {
  const checkedOut = [ORIGIN, 'config branch.fix.remote https://github.com/contrib/app.git', 'config branch.fix.merge refs/heads/main'];
  uses(12, checkout(checkedOut, { ...MINE, 'repos/me/app/pulls head=contrib:main state=open': [pull(12)] }));
});

await test('--pr takes the one with that number, and nothing else', () => {
  const run = checkout([ORIGIN], { ...MINE, 'repos/me/app/pulls/7': pull(7) });
  uses(7, run, '--pr', '7');
  assert.match(run('--pr', '8').stderr, /HTTP 404[\s\S]*--body description\.md/);
  assert.match(run('--pr', '../7').stderr, /^--pr needs the number/);
  assert.match(run().stderr, /^The branch fix has no pull request\. .*--pr 12/);
});

await test('the owner comes from any address of a repository', () => {
  for (const address of ['git@github.com:me/app.git', 'https://github.com/me/app', 'ssh://git@github.com:22/me/app.git/', 'work:me/app.js.git']) assert.equal(ownerIn(address), 'me', address);
  assert.equal(ownerIn('app'), null);
});
