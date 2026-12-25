import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const MAIN = fileURLToPath(new URL('main.ts', import.meta.url));
const BODY = '## Criteria\n\n1. **Search**\n   Given /\n   - Then see "Tea"\n2. **Pay**\n   Given /\n   - Then see "Paid"\n';
const pull = (number: number, state = 'open'): object => ({ number, title: 'Sell tea', state, body: BODY });

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-main-'));
process.on('exit', () => { fs.rmSync(temporary, { recursive: true, force: true }); });

type Run = (...args: string[]) => { status: number | null; stderr: string };

const FAKE_GH = `import fs from 'node:fs';
const answer = JSON.parse(fs.readFileSync(new URL('answers.json', import.meta.url), 'utf8'))[process.argv.slice(2).join(' ')];
if (answer === undefined) { console.error('gh: refused (HTTP 403)'); process.exit(1); }
console.log(JSON.stringify(answer));
`;

function withGitHub(answers: Record<string, unknown>): Run {
  const folder = fs.mkdtempSync(path.join(temporary, 'app-'));
  fs.writeFileSync(path.join(folder, 'answers.json'), JSON.stringify(answers));
  fs.writeFileSync(path.join(folder, 'gh.ts'), FAKE_GH);
  fs.writeFileSync(path.join(folder, 'gh'), `#!/bin/sh\nexec '${process.execPath}' '${folder}/gh.ts' "$@"\n`, { mode: 0o755 });
  const PATH = `${folder}${path.delimiter}${process.env['PATH'] ?? ''}`;
  return (...args) => spawnSync(process.execPath, [MAIN, 'to-playwright', ...args], { cwd: folder, env: { ...process.env, PATH }, encoding: 'utf8', stdio: 'pipe', timeout: 30_000 });
}

const VIEW = '--json number,title,body';
const REST = 'api -X GET repos/{owner}/{repo}/pulls -F head={owner}:{branch} -f state=all';

function uses(number: number, run: Run, ...args: string[]): void {
  const { status, stderr } = run(...args);
  assert.equal(status, 1);
  assert.match(stderr, new RegExp(`^Using pull request ${number}: Sell tea\n\n--check is missing[\\s\\S]*1\\. Search`));
}

await test('it takes the pull request that gh finds, says which one, and never waits for an answer', () => {
  const run = withGitHub({ [`pr view ${VIEW}`]: pull(12), [`pr view 7 ${VIEW}`]: pull(7), [REST]: [pull(1)] });
  uses(12, run);
  uses(7, run, '--pr', '7');
});

await test('where gh can only use REST it takes the open pull request of the branch, or else the last one', () => {
  uses(12, withGitHub({ [REST]: [pull(13, 'closed'), pull(12)] }));
  uses(13, withGitHub({ [REST]: [pull(13, 'closed'), pull(11, 'closed')] }));
  uses(7, withGitHub({ 'api repos/{owner}/{repo}/pulls/7': pull(7) }), '--pr', '7');
});

await test('without a pull request it says how to go on', () => {
  assert.match(withGitHub({ [REST]: [] })().stderr, /^Found no pull request of the branch you are on\. .*--pr 12/);
  assert.match(withGitHub({})().stderr, /HTTP 403[\s\S]*--body description\.md/);
  assert.match(withGitHub({ 'api repos/{owner}/{repo}/pulls/../7': pull(7) })('--pr', '../7').stderr, /^Couldn't read the pull request/);
});
