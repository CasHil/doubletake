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
  return loaded.cards;
}

await test('the demo shows a passing, failing, unchecked, text-only, waiting and unproven PR without any account', async () => {
  const cards = await feed();
  assert.deepEqual(cards.map(({ number, state, proof }) => [number, state, proof.verdict ?? proof.kind]), [
    [128, 'ready', 'pass'], [131, 'ready', 'pass'], [135, 'ready', 'text'], [136, 'ready', 'pass'], [133, 'waiting', 'pass'],
    [126, 'blocked', 'fail'], [124, 'blocked', 'unchecked'], [57, 'blocked', 'none'],
  ]);
});

await test('every clip in the demo is served', async () => {
  const clips = (await feed()).flatMap(({ proof }) => proof.criteria.flatMap(({ before, after: later }) => [before?.clip, later?.clip])).filter((clip) => typeof clip === 'string');
  assert.equal(clips.length, 9);
  for (const clip of clips) assert.equal((await fetcher(clip)).headers.get('content-type'), 'image/gif', clip);
});

await test('merging the bottom of a stack brings up the next one', async () => {
  const low = (await feed()).find(({ number }) => number === 131);
  assert.ok(low);
  const { message } = await postJson(fetcher, '/api/prs/131', { action: 'merge', repo: low.repo, sha: low.sha, base: low.base });
  assert.equal(message, 'Merged #131.');
  assert.deepEqual((await feed()).slice(0, 4).map(({ number }) => number), [128, 132, 135, 136]);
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
