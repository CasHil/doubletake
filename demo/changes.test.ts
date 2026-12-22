import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseCriteria } from '../format/criteria.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function readChange(name: string): { patch: string; description: string } {
  const folder = join(here, 'changes', name);
  return { patch: join(folder, 'change.patch'), description: readFileSync(join(folder, 'description.md'), 'utf8') };
}

async function withApp(patch: string | null, visit: (origin: string) => Promise<void>): Promise<void> {
  const copy = mkdtempSync(join(tmpdir(), 'doubletake-demo-'));
  cpSync(join(here, 'app'), copy, { recursive: true });
  if (patch !== null) execFileSync('git', ['apply', patch], { cwd: copy });
  const server = spawn(process.execPath, ['server.ts'], { cwd: copy, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const line: unknown = await once(server.stdout, 'data', { signal: AbortSignal.timeout(10_000) });
    await visit(String(line).trim());
  } finally {
    server.kill();
    rmSync(copy, { recursive: true });
  }
}

const read = async (url: string): Promise<string> => (await fetch(url)).text();

for (const [name, count] of [['search', 3], ['brew-times', 1]] as const) {
  await test(`the description of "${name}" has a title and criteria that parse`, () => {
    const { description } = readChange(name);
    const { criteria, problems } = parseCriteria(description);
    assert.match(description, /^# \S/);
    assert.deepEqual(problems, []);
    assert.deepEqual(criteria.map((c) => c.error), Array.from({ length: count }, () => null));
  });
}

await test('the base app lists every tea and has no search', async () => {
  await withApp(null, async (origin) => {
    const html = await read(`${origin}/?q=green`);
    assert.match(html, /Assam/);
    assert.match(html, /Rooibos/);
    assert.doesNotMatch(html, /Search teas/);
    assert.equal((await fetch(`${origin}/missing`)).status, 404);
  });
});

await test('"search" makes its criteria hold, and escapes what was typed', async () => {
  await withApp(readChange('search').patch, async (origin) => {
    const green = await read(`${origin}/?q=green`);
    assert.match(green, /Sencha/);
    assert.doesNotMatch(green, /Assam/);
    assert.match(await read(`${origin}/?q=coffee`), /No teas match/);
    assert.match(await read(`${origin}/`), /Assam[\s\S]*Rooibos/);
    assert.match(await read(`${origin}/?q=%22%3E%3Cb%3E`), /“&quot;&gt;&lt;b&gt;”/);
  });
});

await test('"brew-times" works, but its criterion already holds on the base app', async () => {
  const { patch, description } = readChange('brew-times');
  const looksFor = parseCriteria(description).criteria[0]?.steps[0]?.args[0];
  assert.equal(looksFor, '3 minutes');
  await withApp(null, async (origin) => {
    const base = await read(origin);
    assert.ok(base.includes(looksFor));
    assert.doesNotMatch(base, /Brew for/);
  });
  await withApp(patch, async (origin) => assert.match(await read(origin), /Brew for 3 minutes/));
});
