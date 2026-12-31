import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn } from '../demo/app.ts';
import { fakeGitHub, fakePr, type FakePr } from '../demo/github.ts';
import { passing } from '../demo/results.ts';
import type { Card } from '../shared/card.ts';
import { cardFor } from '../server/feed.ts';
import { merge, mergeApproved } from '../server/merge.ts';
import { handle } from '../server/routes.ts';
import { arrange, countsOf, loadCards, type Fetch } from './cards.ts';
import { decider, DOUBLE_TAP_MS, UNDO_MS, type Decision, type Outcome } from './decide.ts';

function serverFor(prs: FakePr[]): Fetch {
  const app = appOn(fakeGitHub({ prs }));
  return async (url, init) => (await handle(new Request(`https://review.example.com${url}`, init), app, 'b1')) ?? new Response(null, { status: 404 });
}

const pr = (number: number, extra: Partial<FakePr> = {}): FakePr => fakePr({ number, results: passing(), ...extra });

const base = await cardFor(appOn(fakeGitHub({ prs: [pr(1)] })), { repo: 'acme/site', number: 1 });
assert.ok(base);
const cardOf = (number: number, extra: Partial<Card> = {}): Card => ({ ...base, number, head: `branch-${number}`, ...extra });
const numbers = (cards: Card[]): number[] => cards.map(({ number }) => number);

await test('what is ready and what still has checks running are told apart, and the rest is left out', () => {
  const { ready, checking } = arrange([cardOf(1, { place: 'hidden' }), cardOf(2, { place: 'checking' }), cardOf(3), cardOf(4)]);
  assert.deepEqual([numbers(ready), numbers(checking)], [[3, 4], [2]]);
});

await test('the counts name each verdict once, and nothing without criteria', () => {
  const criterion = { n: 1, title: 'x', options: [], phone: false, reason: null, before: null, after: null, both: null, end: null };
  const criteria = (['fail', 'pass', 'unchecked', 'pass'] as const).map((verdict) => ({ ...criterion, verdict }));
  assert.equal(countsOf(cardOf(1, { proof: { ...base.proof, criteria } })), '2 proven, 1 failed, 1 unchecked');
  assert.equal(countsOf(cardOf(1, { proof: { ...base.proof, criteria: [] } })), '');
});

await test('cards show as soon as they load, and the ones that did not load are counted', async () => {
  const parts: string[] = [];
  const server = serverFor([pr(1), pr(2, { checks: null }), pr(3)]);
  const flaky: Fetch = async (url, init) => (url.startsWith('/api/prs/3') ? new Response('', { status: 502 }) : server(url, init));
  const loaded = await loadCards(flaky, { onPart: ({ feed: { ready, checking }, left }) => parts.push(`${ready.length + checking.length} cards, ${left} left`) });
  assert.ok(loaded.kind === 'cards');
  assert.deepEqual([numbers(loaded.feed.ready), numbers(loaded.feed.checking), loaded.missing, loaded.build], [[1], [2], 1, 'b1']);
  assert.deepEqual([parts.length, parts[0], parts.at(-1)], [4, '0 cards, 3 left', '2 cards, 0 left']);
});

await test('a slow PR does not hold up the others', async () => {
  const server = serverFor([pr(1), pr(2)]);
  const slow = Promise.withResolvers<void>();
  const fetcher: Fetch = async (url, init) => {
    if (url.startsWith('/api/prs/1')) await slow.promise;
    return server(url, init);
  };
  const seen: number[][] = [];
  const loaded = await loadCards(fetcher, { onPart: ({ feed: { ready } }) => { seen.push(numbers(ready)); if (ready.length === 1) slow.resolve(); } });
  assert.deepEqual(seen, [[], [2], [2, 1]]);
  assert.equal(loaded.kind, 'cards');
});

await test('a refresh keeps the cards on screen until their new version is there, and drops closed ones at once', async () => {
  const seen: string[][] = [];
  await loadCards(serverFor([pr(1, { title: 'New title' })]), { known: [cardOf(1, { title: 'Old title' }), cardOf(2)], onPart: ({ feed: { ready } }) => seen.push(ready.map(({ title }) => title)) });
  assert.deepEqual(seen, [['Old title'], ['New title']]);
});

await test('a PR that was closed while loading is left out quietly', async () => {
  const server = serverFor([pr(1)]);
  const gone: Fetch = async (url, init) => (url.startsWith('/api/prs/1') ? new Response('', { status: 404 }) : server(url, init));
  const loaded = await loadCards(gone);
  assert.ok(loaded.kind === 'cards');
  assert.deepEqual([loaded.feed.ready.length, loaded.missing], [0, 0]);
});

const pause = async (): Promise<void> => {};

const cutOff = (): Response => new Response(new ReadableStream({ start: (stream) => stream.error(new TypeError('network error')) }), { status: 200 });

await test('an answer that is cut off halfway is asked for again', async () => {
  const server = serverFor([pr(1)]);
  const asked: string[] = [];
  const patchy: Fetch = async (url, init) => {
    asked.push(url);
    return asked.filter((one) => one === url).length === 1 ? cutOff() : server(url, init);
  };
  const loaded = await loadCards(patchy, { pause });
  assert.ok(loaded.kind === 'cards');
  assert.deepEqual([loaded.feed.ready.length, loaded.missing, asked.length], [1, 0, 4]);
  assert.deepEqual(await loadCards(async () => cutOff(), { pause }), { kind: 'failed', why: 'The connection failed or took too long.' });
});

await test('an expired login, an error and no connection are told apart', async () => {
  const redirected = Object.defineProperty(new Response(null, { status: 200 }), 'type', { value: 'opaqueredirect' });
  Object.defineProperty(redirected, 'ok', { value: false });
  assert.deepEqual(await loadCards(async () => redirected), { kind: 'login' });
  assert.deepEqual(await loadCards(async () => Response.json({ message: 'GitHub answered 401.' }, { status: 502 })), { kind: 'failed', why: 'GitHub answered 401.' });
  assert.deepEqual(await loadCards(async () => new Response('<p>Hello</p>')), { kind: 'failed', why: "The app's answer made no sense. Close the app and open it again." });
  assert.deepEqual(await loadCards(async () => { throw new TypeError('offline'); }, { pause }), { kind: 'failed', why: 'The connection failed or took too long.' });
});

function screen(fetcher: Fetch) {
  const log: string[] = [];
  let undo: (() => void) | undefined;
  const decide = decider(fetcher, {
    say: (text) => log.push(text),
    offerUndo: (text, undoNow) => { log.push(text); undo = undoNow; return () => log.push('undo over'); },
    report: (result: Outcome) => log.push(result.message),
    reload: () => log.push('reload'),
  });
  const decision: Decision = {
    pr: { repo: 'acme/site', number: 1, sha: pr(1).sha, seen: base?.seen ?? '' },
    body: { action: 'merge', sha: pr(1).sha, base: 'main', seen: base?.seen ?? '' },
    doing: 'Merging',
    setAside: () => { log.push('away'); return () => log.push('back'); },
  };
  return { log, decide, decision, undo: () => undo?.() };
}

const settle = async (): Promise<void> => { for (let i = 0; i < 100; i += 1) await Promise.resolve(); };

await test('a merge waits for the undo time, and undo stops it and returns the card', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  let posts = 0;
  const view = screen(async () => { posts += 1; return Response.json({ ok: true, message: 'Merged #1.' }); });
  const shown = cardOf(1, { sha: pr(1).sha });
  view.decide.afterUndo(view.decision);
  assert.ok(view.decide.isDecided(shown));
  assert.equal(view.decide.isDecided({ ...shown, sha: 'newer' }), false);
  view.undo();
  mock.timers.tick(UNDO_MS + 1);
  await settle();
  assert.equal(posts, 0);
  assert.deepEqual(view.log, ['away', 'Merging', 'back']);
  assert.equal(view.decide.isDecided(shown), false);
  view.log.length = 0;
  view.decide.afterUndo(view.decision);
  mock.timers.tick(UNDO_MS + 1);
  await settle();
  mock.timers.reset();
  assert.equal(posts, 1);
  assert.deepEqual(view.log, ['away', 'Merging', 'undo over', 'Merging', 'Merged #1.', 'reload']);
  assert.ok(view.decide.isDecided(shown));
});

await test('a double tap merges one pull request, once, and undo stops it', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const posts: string[] = [];
  const { decide, decision, undo } = screen(async (url) => { posts.push(url); return Response.json({ ok: true, message: 'Merged.' }); });
  const next = { ...decision, pr: { ...decision.pr, number: 2 } };
  decide.afterUndo(decision);
  decide.afterUndo(decision);
  undo();
  mock.timers.tick(UNDO_MS + 1);
  await settle();
  assert.deepEqual(posts, []);
  decide.afterUndo(decision);
  mock.timers.tick(DOUBLE_TAP_MS - 1);
  decide.afterUndo(next);
  mock.timers.tick(1);
  decide.afterUndo(decision);
  mock.timers.tick(UNDO_MS);
  await settle();
  assert.deepEqual(posts, ['/api/prs/1']);
  void decide.now({ ...decision, pr: { ...decision.pr, number: 4 } });
  decide.afterUndo(next);
  assert.equal(decide.isDecided(next.pr), false);
  decide.afterUndo({ ...next, pr: { ...next.pr, number: 3 }, swiped: true });
  assert.ok(decide.isDecided({ ...next.pr, number: 3 }));
  mock.timers.tick(DOUBLE_TAP_MS);
  decide.afterUndo(next);
  assert.ok(decide.isDecided(next.pr));
  mock.timers.tick(UNDO_MS);
  await settle();
  mock.timers.reset();
  assert.deepEqual(posts.slice(-1), ['/api/prs/2']);
});

await test('a refused or failed decision brings the card back, and a stale one reloads the feed', async () => {
  const refused = screen(serverFor([pr(1, { checks: 'failure' })]));
  await refused.decide.now(refused.decision);
  assert.deepEqual(refused.log, ['away', 'Merging', "#1 can't merge. A check failed.", 'back']);
  const forbidden = { why: 'Not allowed.', url: 'https://github.com/acme/site/pull/1' };
  const byGitHub = screen(async () => Response.json({ ok: false, message: "GitHub didn't merge #1.", refused: forbidden }, { status: 409 }));
  const heard: unknown[] = [];
  await byGitHub.decide.now({ ...byGitHub.decision, setAside: () => (why) => { heard.push(why); } });
  assert.deepEqual(heard, [forbidden]);
  const offline = screen(async () => { throw new TypeError('offline'); });
  await offline.decide.now(offline.decision);
  assert.deepEqual(offline.log.slice(2), ['No connection. Try again.', 'back']);
  const stale = screen(serverFor([]));
  await stale.decide.now(stale.decision);
  assert.deepEqual(stale.log.slice(2), ["#1 isn't open here any more.", 'back', 'reload']);
});

async function approveWaiting(refusing = false) {
  const waiting = pr(1, { checks: null });
  const fake = fakeGitHub({ prs: [waiting], ...(refusing && { failing: (call: string) => (call.startsWith('PUT') ? 405 : null) }) });
  const app = appOn(fake);
  const server: Fetch = async (url, init) => (await handle(new Request(`https://review.example.com${url}`, init), app, 'b1')) ?? new Response(null, { status: 404 });
  const view = screen(server);
  const card = async (): Promise<Card> => (await cardFor(app, waiting)) ?? assert.fail('no card');
  const seen = await card();
  await view.decide.now({ ...view.decision, pr: seen, body: { action: 'merge', sha: seen.sha, base: seen.base, seen: seen.seen } });
  const back = async (): Promise<boolean> => { const now = await card(); return now.place === 'ready' && !view.decide.isDecided(now); };
  return { waiting, app, card, back, view, seen };
}

await test('an approved pull request comes back in an app that stays open when its description changes', async () => {
  const { waiting, back, view, seen } = await approveWaiting();
  waiting.checks = 'success';
  assert.equal(await back(), false);
  assert.ok(view.decide.isDecided(seen));
  waiting.body = 'Another promise.';
  assert.equal(await back(), true);
});

await test('an approved pull request comes back in an app that stays open when GitHub refuses it, and can be tried again', async () => {
  const { waiting, app, card, back } = await approveWaiting(true);
  waiting.checks = 'success';
  assert.equal((await mergeApproved(app, [await card()]))[0]?.ok, false);
  assert.equal(await back(), true);
  const first = await card();
  assert.equal((await merge(app, first)).refused?.why, 'Refused.');
  assert.equal((await card()).seen, first.seen);
});
