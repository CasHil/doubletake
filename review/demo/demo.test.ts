import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite } from '../build.ts';
import { loadCards, type Fetch } from '../app/cards.ts';
import { postJson } from '../app/decide.ts';
import { startDemo } from './main.ts';

const server = await startDemo(0);
const address = server.address();
assert.ok(address && typeof address === 'object');
const origin = `http://127.0.0.1:${address.port}`;
const fetcher: Fetch = (url, init) => fetch(origin + url, init);

async function feed() {
  const loaded = await loadCards(fetcher);
  assert.ok(loaded.kind === 'cards');
  return loaded.feed;
}

await test('the demo has something ready, something with checks running, and something it leaves out, without any account', async () => {
  const { ready, checking } = await feed();
  assert.deepEqual(ready.map(({ number, proof }) => [number, proof.verdict ?? proof.kind]), [[128, 'pass'], [131, 'pass'], [135, 'text'], [136, 'pass'], [138, 'versions']]);
  assert.deepEqual(checking.map(({ number }) => number), [133]);
});

await test('every clip in the demo is served', async () => {
  const clips = (await feed()).ready.flatMap(({ proof }) => [proof.versions?.clip, ...proof.criteria.map(({ both }) => both)]).filter((clip) => typeof clip === 'string');
  assert.equal(clips.length, 4);
  for (const clip of clips) assert.equal((await fetcher(clip)).headers.get('content-type'), 'image/webp', clip);
});

await test('merging the bottom of a stack brings up the next one', async () => {
  const low = (await feed()).ready.find(({ number }) => number === 131);
  assert.ok(low);
  const { message } = await postJson(fetcher, '/api/prs/131', { action: 'merge', repo: low.repo, sha: low.sha, base: low.base, seen: low.seen });
  assert.equal(message, 'Merged #131.');
  assert.deepEqual((await feed()).ready.map(({ number }) => number), [128, 132, 135, 136, 138]);
});

await test('the page runs no inline code, and a title cannot break out of it', async () => {
  const out = mkdtempSync(join(tmpdir(), 'doubletake-build-'));
  const build = await buildSite(`<script>"Ada's"`, out);
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  assert.match(html, /<title>&lt;script&gt;&quot;Ada&#39;s&quot;<\/title>/);
  assert.ok(html.includes(`/main.js?v=${build}`));
  assert.doesNotMatch(html, /<script(?![^>]* src=)|\son\w+=|\{\{/);
  assert.match(readFileSync(join(out, 'manifest.webmanifest'), 'utf8'), /"name": "<script>\\"Ada's\\""/);
});

server.close();
