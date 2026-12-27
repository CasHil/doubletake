import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { fakeCloudflare } from '../review/cloudflare/fake.ts';

await test('a dry run plans the project, the upload and then the address, and sends nothing', async () => {
  const fake = await fakeCloudflare();
  const env = { PATH: process.env['PATH'], CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_API_TOKEN: 'cf-token', CLOUDFLARE_API_BASE_URL: fake.base };
  const { stdout } = await promisify(execFile)(process.execPath, [join(import.meta.dirname, 'deploy.ts'), '--project', 'acme-docs', '--hostname', 'docs.example.com', '--dry-run'], { env });
  fake.server.close();
  assert.deepEqual([...stdout.matchAll(/^Would (?:send \w+ \S+|run wrangler pages deploy)/gm)].map(([line]) => line), [
    'Would send POST /accounts/acc/pages/projects',
    'Would run wrangler pages deploy',
    'Would send POST /accounts/acc/pages/projects/acme-docs/domains',
    'Would send POST /zones/z1/dns_records',
  ]);
  assert.ok(fake.calls.every((call) => call.startsWith('GET ')));
});
