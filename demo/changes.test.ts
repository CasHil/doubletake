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

for (const [name, count] of [['split', 3], ['tip', 1]] as const) {
  await test(`the description of "${name}" has a title and criteria that parse`, () => {
    const { description } = readChange(name);
    const { criteria, problems } = parseCriteria(description);
    assert.match(description, /^# \S/);
    assert.deepEqual(problems, []);
    assert.deepEqual(criteria.map((c) => c.error), Array.from({ length: count }, () => null));
  });
}

await test('the base app shows the total, and has no split and no tip', async () => {
  await withApp(null, async (origin) => {
    const html = await read(`${origin}/?people=4`);
    assert.match(html, /€80/);
    assert.doesNotMatch(html, /Split the bill|each/);
    assert.equal((await fetch(`${origin}/font.woff2`)).headers.get('content-type'), 'font/woff2');
    assert.equal((await fetch(`${origin}/missing`)).status, 404);
  });
});

await test('"split" makes its criteria hold, and escapes what was typed', async () => {
  await withApp(readChange('split').patch, async (origin) => {
    assert.match(await read(`${origin}/?people=4`), /€20 each/);
    assert.match(await read(`${origin}/?people=3`), /€26\.67 each/);
    const cutsFor = async (people: number): Promise<number> => (await read(`${origin}/?people=${people}`)).match(/class="cut" style/g)?.length ?? 0;
    assert.deepEqual([await cutsFor(1), await cutsFor(4), await cutsFor(1000)], [0, 3, 19]);
    for (const people of ['0', '-2', '1.5', 'four']) assert.match(await read(`${origin}/?people=${people}`), /Enter 1 or more people/);
    const untouched = await read(`${origin}/`);
    assert.match(untouched, /€80/);
    assert.doesNotMatch(untouched, /each|Enter 1 or more|class="cut" style/);
    assert.match(await read(`${origin}/?people=%22%3E%3Cb%3E`), /value="&quot;&gt;&lt;b&gt;"/);
  });
});

await test('"tip" works, but its criterion already holds on the base app', async () => {
  const { patch, description } = readChange('tip');
  const looksFor = parseCriteria(description).criteria[0]?.steps[0]?.args[0];
  assert.equal(looksFor, 'Tip');
  await withApp(null, async (origin) => {
    const base = await read(origin);
    assert.ok(base.includes(looksFor));
    assert.doesNotMatch(base, /€88/);
  });
  await withApp(patch, async (origin) => assert.match(await read(origin), /€88/));
});
