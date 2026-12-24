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

await test('the demo shows a passing, failing, unchecked, stacked, text-only, waiting and unproven PR without any account', async () => {
  const cards = await feed();
  assert.deepEqual(cards.map(({ number, state, proof, stack }) => [number, state, proof.verdict ?? proof.kind, stack?.at ?? 0]), [
    [128, 'ready', 'pass', 0], [131, 'ready', 'pass', 1], [132, 'ready', 'pass', 2], [135, 'ready', 'text', 0], [136, 'ready', 'pass', 0], [133, 'waiting', 'pass', 0],
    [126, 'blocked', 'fail', 0], [124, 'blocked', 'unchecked', 0], [57, 'blocked', 'none', 0],
  ]);
});

await test('every clip in the demo is served', async () => {
  const clips = (await feed()).flatMap(({ proof }) => proof.criteria.flatMap(({ before, after: later }) => [before?.clip, later?.clip])).filter((clip) => typeof clip === 'string');
  assert.equal(clips.length, 11);
  for (const clip of clips) assert.equal((await fetcher(clip)).headers.get('content-type'), 'image/gif', clip);
});

await test('approving the top of the stack and merging the bottom merges both', async () => {
  const [low, top] = (await feed()).filter(({ stack }) => stack);
  assert.ok(low && top);
  const merge = (card: typeof low) => postJson(fetcher, `/api/prs/${card.number}`, { action: 'merge', repo: card.repo, sha: card.sha, base: card.base });
  assert.match((await merge(top)).message, /^Approved #132/);
  assert.equal((await merge(low)).message, 'Merged #131, then #132.');
  assert.equal((await feed()).length, 7);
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
