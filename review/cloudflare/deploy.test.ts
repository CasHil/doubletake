import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { z } from 'zod';
import { parseSettings } from '../settings.ts';
import { cloudflare } from './api.ts';
import { deploy, pagesConfig, type WranglerCall } from './deploy.ts';
import { fakeCloudflare } from './fake.ts';

const EXAMPLE = join(import.meta.dirname, '..', '..', 'examples', 'review-app', 'doubletake.json');
const settings = { ...parseSettings(readFileSync(EXAMPLE, 'utf8')), hostname: 'review.example.com' };
const temporary = (): string => mkdtempSync(join(tmpdir(), 'doubletake-deploy-'));
const SETTINGS = join(temporary(), 'doubletake.json');
writeFileSync(SETTINGS, JSON.stringify(settings));

await test('a deploy sets up first, then sends secrets on stdin only, then the built files', async () => {
  const fake = await fakeCloudflare();
  const calls: WranglerCall[] = [];
  const lines: string[] = [];
  const print = (line: string): void => { lines.push(line); };
  const folder = temporary();
  const api = cloudflare({ account: 'acc', token: 'cf-token', base: fake.base, dryRun: false, print });
  const url = await deploy({ api, settings, print, folder, dryRun: false, emails: 'ada@example.com', githubToken: 'gh-secret', wrangler: (call) => calls.push(call) });
  fake.server.close();
  assert.equal(url, 'https://review.example.com');
  assert.deepEqual(calls.map(({ args, input }) => [args.slice(0, 4).join(' '), input]), [
    ['pages secret put GITHUB_TOKEN', 'gh-secret'], ['pages secret put REVIEWER_EMAILS', 'ada@example.com'], ['pages deploy --project-name acme-doubletake', undefined],
  ]);
  const config = readFileSync(join(folder, 'wrangler.json'), 'utf8');
  assert.deepEqual(z.object({ kv_namespaces: z.unknown() }).parse(JSON.parse(config)).kv_namespaces, [{ binding: 'STORE', id: 'id-1' }]);
  assert.doesNotMatch(config + lines.join('\n'), /gh-secret|ada@example\.com/);
  const worker = z.object({ default: z.object({ fetch: z.function({ input: [z.unknown(), z.unknown()], output: z.promise(z.instanceof(Response)) }) }) });
  const built = worker.parse(await import(pathToFileURL(join(folder, 'public', '_worker.js')).href));
  const refused = await built.default.fetch(new Request('https://review.example.com/'), { SETTINGS: JSON.stringify(settings), ACCESS_AUD: 'x', REVIEWER_EMAILS: 'ada@example.com' });
  assert.equal(refused.status, 403);
});

await test('the settings reach the worker whole', () => {
  const config = z.object({ vars: z.object({ SETTINGS: z.string() }) }).parse(pagesConfig({ settings, build: 'b', deployed: { aud: 'a', storeId: 's', host: 'h' } }));
  assert.deepEqual(parseSettings(config.vars.SETTINGS), settings);
});

const run = (script: string, args: string[], env: Record<string, string>) =>
  promisify(execFile)(process.execPath, [join(import.meta.dirname, '..', script), '--settings', SETTINGS, ...args], { env: { PATH: process.env['PATH'], ...env } });

await test('the setup command runs against a server, and a dry run needs no account', async () => {
  const fake = await fakeCloudflare();
  const env = { CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_API_TOKEN: 'cf-token', CLOUDFLARE_API_BASE_URL: fake.base, REVIEWER_EMAILS: 'ada@example.com' };
  assert.match((await run('setup.ts', [], env)).stdout, /Set up\. The app will be at https:\/\/review\.example\.com/);
  assert.equal(fake.values.size, 2);
  fake.server.close();
  assert.match((await run('setup.ts', ['--dry-run'], { REVIEWER_EMAILS: 'ada@example.com' })).stdout, /Dry run: nothing was changed\./);
  await assert.rejects(run('setup.ts', [], {}), /CLOUDFLARE_ACCOUNT_ID/);
});
