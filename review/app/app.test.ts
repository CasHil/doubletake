import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn } from '../demo/app.ts';
import { fakeGitHub, fakePr, passing, type FakePr } from '../demo/github.ts';
import type { Card } from '../shared/card.ts';
import { cardFor } from '../server/feed.ts';
import { handle } from '../server/routes.ts';
import { arrange, countsOf, loadCards, type Fetch } from './cards.ts';
import { decider, UNDO_MS, type Decision, type Outcome } from './decide.ts';

function serverFor(prs: FakePr[]): Fetch {
  const app = appOn(fakeGitHub({ prs }));
  return async (url, init) => (await handle(new Request(`https://review.example.com${url}`, init), app, 'b1')) ?? new Response(null, { status: 404 });
}

const pr = (number: number, extra: Partial<FakePr> = {}): FakePr => fakePr({ number, results: passing(), ...extra });

const base = await cardFor(appOn(fakeGitHub({ prs: [pr(1)] })), { repo: 'acme/site', number: 1 });
assert.ok(base);
const cardOf = (number: number, extra: Partial<Card> = {}): Card => ({ ...base, number, head: `branch-${number}`, ...extra });
const numbers = (cards: Card[]): number[] => arrange(cards).map(({ number }) => number);

await test('ready comes first, then waiting, then blocked, and what you sent back last', () => {
  assert.deepEqual(numbers([cardOf(1, { state: 'blocked' }), cardOf(2, { sentBack: true }), cardOf(3, { state: 'waiting' }), cardOf(4)]), [4, 3, 1, 2]);
});

await test('a stack stays together, bottom first, each card marked with its place', () => {
  const stack = [cardOf(9, { base: 'branch-7' }), cardOf(5), cardOf(7, { base: 'branch-6' }), cardOf(6), cardOf(3, { state: 'blocked' })];
  assert.deepEqual(arrange(stack).map(({ number, stack: place }) => [number, place?.at, place?.of]), [[6, 1, 3], [7, 2, 3], [9, 3, 3], [5, undefined, undefined], [3, undefined, undefined]]);
  assert.equal(numbers([cardOf(1, { base: 'branch-2' }), cardOf(2, { base: 'branch-1' })]).length, 2);
});

await test('an approved PR leaves the feed until something blocks it', () => {
  assert.deepEqual(numbers([cardOf(1, { approved: true }), cardOf(2, { approved: true, state: 'waiting' }), cardOf(3, { approved: true, state: 'blocked' })]), [3]);
});

const heldOf = (extra: Partial<Card>): string | null | undefined => arrange([cardOf(1, extra)])[0]?.held;

await test('only what you can decide on now is for you, and the rest says why not', () => {
  const shown = { options: [], phone: false, reason: null, before: null, after: null, spots: [], moreSpots: 0, words: [] };
  const page = { ...shown, path: '/', look: 'same' as const };
  const added = { ...shown, n: 1, title: 'x', verdict: 'pass' as const };
  const kept = { ...added, options: ['kept'] };
  const nothing = { ...base.proof, criteria: [], pages: [] };
  const same = 'Nothing to compare, old and new look the same';
  assert.equal(heldOf({ proof: { ...nothing, pages: [page, { ...page, look: 'different' }] } }), null);
  assert.equal(heldOf({ proof: { ...nothing, criteria: [kept, added] } }), null);
  assert.equal(heldOf({ proof: { ...nothing, pages: [page] } }), same);
  assert.equal(heldOf({ proof: { ...nothing, criteria: [kept], pages: [page] } }), same);
  assert.equal(heldOf({ proof: nothing }), 'Only its description says that nothing visible changes');
  assert.equal(heldOf({ proof: { ...nothing, kind: 'none' } }), 'No proof of what this changes');
  assert.equal(heldOf({ onto: 'low' }), 'Waits for the pull request below it, low');
  assert.equal(heldOf({ state: 'waiting', why: 'Checks are running', onto: 'low' }), 'Checks are running');
  assert.match(heldOf({ sentBack: true }) ?? '', /You sent this back/);
});

await test('the counts name each verdict once, and nothing without criteria', () => {
  const criterion = { n: 1, title: 'x', options: [], phone: false, reason: null, before: null, after: null };
  const criteria = (['fail', 'pass', 'unchecked', 'pass'] as const).map((verdict) => ({ ...criterion, verdict }));
  assert.equal(countsOf(cardOf(1, { proof: { ...base.proof, criteria } })), '2 proven, 1 failed, 1 unchecked');
  assert.equal(countsOf(cardOf(1, { proof: { ...base.proof, criteria: [] } })), '');
});

await test('cards show as soon as they load, and the ones that did not load are counted', async () => {
  const parts: string[] = [];
  const server = serverFor([pr(1), pr(2, { checks: null }), pr(3)]);
  const flaky: Fetch = async (url, init) => (url.startsWith('/api/prs/3') ? new Response('', { status: 502 }) : server(url, init));
  const loaded = await loadCards(flaky, { onPart: ({ cards, left, total }) => parts.push(`${cards.length} cards, ${left} of ${total} left`) });
  assert.ok(loaded.kind === 'cards');
  assert.deepEqual([loaded.cards.map(({ number }) => number), loaded.missing, loaded.build], [[1, 2], 1, 'b1']);
  assert.deepEqual([parts.length, parts[0], parts.at(-1)], [4, '0 cards, 3 of 3 left', '2 cards, 0 of 3 left']);
});

await test('a slow PR does not hold up the others', async () => {
  const server = serverFor([pr(1), pr(2)]);
  const slow = Promise.withResolvers<void>();
  const fetcher: Fetch = async (url, init) => {
    if (url.startsWith('/api/prs/1')) await slow.promise;
    return server(url, init);
  };
  const seen: number[][] = [];
  const loaded = await loadCards(fetcher, { onPart: ({ cards }) => { seen.push(cards.map(({ number }) => number)); if (cards.length === 1) slow.resolve(); } });
  assert.deepEqual(seen, [[], [2], [2, 1]]);
  assert.equal(loaded.kind, 'cards');
});

await test('a refresh keeps the cards on screen until their new version is there, and drops closed ones at once', async () => {
  const seen: string[][] = [];
  await loadCards(serverFor([pr(1, { title: 'New title' })]), { known: [cardOf(1, { title: 'Old title' }), cardOf(2)], onPart: ({ cards }) => seen.push(cards.map(({ title }) => title)) });
  assert.deepEqual(seen, [['Old title'], ['New title']]);
});

await test('a PR that was closed while loading is left out quietly', async () => {
  const server = serverFor([pr(1)]);
  const gone: Fetch = async (url, init) => (url.startsWith('/api/prs/1') ? new Response('', { status: 404 }) : server(url, init));
  const loaded = await loadCards(gone);
  assert.ok(loaded.kind === 'cards');
  assert.deepEqual([loaded.cards.length, loaded.missing], [0, 0]);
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
  assert.deepEqual([loaded.cards.length, loaded.missing, asked.length], [1, 0, 4]);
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
    say: (text, undoNow) => { log.push(text); undo = undoNow; },
    report: (result: Outcome) => log.push(result.message),
    reload: () => log.push('reload'),
  });
  const decision: Decision = {
    pr: { repo: 'acme/site', number: 1, state: 'ready' },
    body: { action: 'merge', sha: pr(1).sha, base: 'main' },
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
  view.decide.afterUndo(view.decision);
  mock.timers.tick(UNDO_MS + 1);
  await settle();
  mock.timers.reset();
  assert.equal(posts, 1);
  assert.equal(view.log.at(-1), 'Merged #1.');
  assert.ok(view.decide.isDecided(shown));
  assert.equal(view.decide.isDecided({ ...shown, state: 'blocked' }), false);
});

await test('a pull request you sent back is listed again once that is done, and a merge from there stays hidden', async () => {
  const view = screen(async () => Response.json({ ok: true, message: 'Sent back #1.' }));
  const listed = cardOf(1, { sha: pr(1).sha, sentBack: true });
  const sending = view.decide.now({ ...view.decision, body: { action: 'sendback', sha: listed.sha, reason: 'Wrong colour' } });
  assert.ok(view.decide.isDecided(listed));
  await sending;
  assert.equal(view.decide.isDecided(listed), false);
  assert.ok(view.decide.isDecided({ ...listed, sentBack: false }));
  mock.timers.enable({ apis: ['setTimeout'] });
  view.decide.afterUndo(view.decision);
  assert.ok(view.decide.isDecided(listed));
  view.undo();
  mock.timers.reset();
});

await test('a refused or failed decision brings the card back, and a stale one reloads the feed', async () => {
  const refused = screen(serverFor([pr(1, { checks: 'failure' })]));
  await refused.decide.now(refused.decision);
  assert.deepEqual(refused.log, ['away', 'Merging', "#1 can't merge. A check failed.", 'back']);
  const offline = screen(async () => { throw new TypeError('offline'); });
  await offline.decide.now(offline.decision);
  assert.deepEqual(offline.log.slice(2), ['No connection. Try again.', 'back']);
  const stale = screen(serverFor([]));
  await stale.decide.now(stale.decision);
  assert.deepEqual(stale.log.slice(2), ["#1 isn't open here any more.", 'back', 'reload']);
});
