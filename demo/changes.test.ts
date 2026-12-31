import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseCriteria } from '../format/criteria.ts';
import { parseVersions } from '../format/versions.ts';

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
    assert.equal((await fetch(`${origin}/text.woff2`)).headers.get('content-type'), 'font/woff2');
    assert.equal((await fetch(`${origin}/missing`)).status, 404);
  });
});

await test('"split" makes its criteria hold, and escapes what was typed', async () => {
  await withApp(readChange('split').patch, async (origin) => {
    assert.match(await read(`${origin}/?people=4`), /€20 each/);
    assert.match(await read(`${origin}/?people=3`), /€26\.67 each/);
    const eyesFor = async (people: number): Promise<number> => (await read(`${origin}/?people=${people}`)).match(/<svg/g)?.length ?? 0;
    assert.deepEqual([await eyesFor(1), await eyesFor(4), await eyesFor(1000)], [1, 4, 8]);
    for (const people of ['0', '-2', '1.5', 'four']) assert.match(await read(`${origin}/?people=${people}`), /Enter 1 or more people/);
    const untouched = await read(`${origin}/`);
    assert.match(untouched, /€80/);
    assert.doesNotMatch(untouched, /each|Enter 1 or more|<svg/);
    assert.match(await read(`${origin}/?people=%22%3E%3Cb%3E`), /value="&quot;&gt;&lt;b&gt;"/);
  });
});

await test('"tip" works, but its criterion already holds on the base app', async () => {
  const { patch, description } = readChange('tip');
  const looksFor = parseCriteria(description).criteria[0]?.steps[0]?.args[0];
  assert.equal(looksFor, '€8');
  await withApp(null, async (origin) => {
    const base = await read(origin);
    assert.ok(base.includes(looksFor));
    assert.doesNotMatch(base, /€88/);
  });
  await withApp(patch, async (origin) => assert.match(await read(origin), /€88/));
});

await test('"versions" asks which of three to build, and each of them splits the bill', async () => {
  const { patch, description } = readChange('versions');
  const asked = parseVersions(description);
  assert.deepEqual(asked?.problems, []);
  assert.deepEqual(asked.criteria.map(({ title, error }) => [title, error]), [['Type it', null], ['Count up', null], ['Tap a number', null]]);
  await withApp(patch, async (origin) => {
    for (const { path } of asked.criteria) assert.match(await read(`${origin}${path}&people=4`), /€20/);
  });
});
