import type { Card } from '../shared/card.ts';
import { cardNode, placeCard, showRefusal, type CardActions } from './card-view.ts';
import { keyOf, loadCards, shortName, type Part } from './cards.ts';
import { checkingNode } from './checking.ts';
import { decider, UNDO_MS, type Outcome, type Refusal } from './decide.ts';
import { button, buzz, calm, el, find } from './dom.ts';
import { finishedNode, type Decided } from './finished.ts';
import { showList } from './list.ts';
import { lookAround } from './looking.ts';
import { messages } from './messages.ts';
import { notificationOffer } from './notify.ts';
import { pauseButton } from './pause.ts';
import { leave } from './swipe.ts';

document.documentElement.dataset['started'] = 'yes';

const feed = find(document, '#feed', HTMLElement);
const loadingNode = find(feed, '.message', HTMLElement);
const toast = find(document, '#toast', HTMLElement);
const dialog = find(document, '#send-back', HTMLDialogElement);
const reasonBox = find(dialog, 'textarea', HTMLTextAreaElement);
const build = find(document, 'meta[name="build"]', HTMLMetaElement).content;
const counter = find(document, '#bar .counter', HTMLElement);
find(document, '#bar', HTMLElement).append(pauseButton());
const WHERE = { comment: 'Posted as a comment on the pull request.', dispatch: "Sent to your automation. It isn't posted on the pull request." };

interface Shown extends Part {
  missing: number;
}

let shown: Shown | null = null;
let loading: Promise<string | null> | null = null;
let nodes = new Map<string, { made: string; asks: string; node: HTMLElement }>();
const refusals = new Map<string, Refusal>();
const decided = new Map<string, Decided>();
let drawn = 0;
let linked = location.hash.slice(1);

const { say, clear, offerUndo } = messages(toast);

function report(result: Outcome): void {
  if (result.refused) clear();
  else say(result.message, result.ok ? UNDO_MS : 3 * UNDO_MS);
  if (result.ok) buzz(15);
}

const notice = (title: string, text: string, next?: { label: string; run: () => void }): HTMLElement =>
  el('section', { className: 'message' }, [el('h1', { textContent: title }), el('p', { textContent: text }), next ? button('action', [next.label], next.run) : null]);

const commitOf = (card: Card): string => `${keyOf(card)}@${card.sha}`;

const open = (cards: Card[] | undefined): Card[] => (cards ?? []).filter((card) => !decide.isDecided(card));

function loadingNotice({ feed: { ready } }: Part): HTMLElement {
  find(loadingNode, '.loading', HTMLElement).textContent = ready.length > 0 ? 'Looking for more' : 'Looking for pull requests that are ready for you';
  return loadingNode;
}

function showEmpty(): void {
  if (!feed.querySelector('.card, .message')) feed.prepend(finishedNode([...decided.values()]));
  lookAround(feed);
}

function setAside(node: HTMLElement, direction: 'left' | 'right'): () => void {
  const focused = node.contains(document.activeElement);
  const drawnThen = drawn;
  const next = node.nextElementSibling ?? node.previousElementSibling;
  const stay = leave(node, direction, () => {
    node.remove();
    showEmpty();
    if (focused && next instanceof HTMLElement) next.focus({ preventScroll: true });
  });
  return () => {
    stay();
    if (drawn !== drawnThen) draw();
    if (drawn !== drawnThen || node.isConnected) return;
    feed.querySelector('.message')?.remove();
    feed.insertBefore(node, next?.isConnected ? next : null);
    node.scrollIntoView({ block: 'start', behavior: calm() ? 'instant' : 'smooth' });
  };
}

function setAsideToMerge(node: HTMLElement, card: Card): (refused?: Refusal) => void {
  const bringBack = setAside(node, 'right');
  return (refused) => {
    if (refused) {
      refusals.set(commitOf(card), refused);
      showRefusal(node, refused);
    }
    bringBack();
    if (refused) nodes.get(keyOf(card))?.node.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
}

function decideOn(card: Card, how: Decided['how'], setItAside: () => (refused?: Refusal) => void): () => (refused?: Refusal) => void {
  return () => {
    decided.set(keyOf(card), { card, how });
    const bringBack = setItAside();
    return (refused) => {
      decided.delete(keyOf(card));
      bringBack(refused);
    };
  };
}

const decide = decider((url, init) => fetch(url, init), { say, offerUndo, report, reload: () => void load() });

const actions: CardActions = {
  merge: (node, card, swiped) => decide.afterUndo({
    pr: card,
    swiped,
    body: { action: 'merge', sha: card.sha, base: card.base, seen: card.seen },
    doing: `Merging ${shortName(card)}`,
    setAside: decideOn(card, 'approved', () => setAsideToMerge(node, card)),
  }),
  sendBack: (node, card, about) => {
    if (decide.isDecided(card)) return;
    askReason(card, about, (reason) => void decide.now({
      pr: card,
      body: { action: 'sendback', sha: card.sha, reason },
      doing: `Sending ${shortName(card)} back`,
      setAside: decideOn(card, 'sent back', () => setAside(node, 'left')),
    }));
  },
  pick: (node, card, picked) => void decide.now({
    pr: card,
    body: { action: 'pick', sha: card.sha, ...picked },
    doing: 'Sending your pick',
    setAside: decideOn(card, 'picked', () => setAside(node, 'right')),
  }),
};

function askReason(card: Card, about: string | null, send: (reason: string) => void): void {
  find(dialog, '.about', HTMLElement).textContent = about ? `${shortName(card)}: ${about}` : `${shortName(card)}: ${card.title}`;
  find(dialog, '.where', HTMLElement).textContent = WHERE[card.sendBack];
  dialog.returnValue = '';
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'send') return;
    send(about ? `${about}: ${reasonBox.value}` : reasonBox.value);
    reasonBox.value = '';
  }, { once: true });
  dialog.showModal();
}

function show(now: Shown): void {
  shown = now;
  draw();
}

function count(ready: number): void {
  counter.hidden = ready === 0;
  counter.textContent = String(ready);
}

const isChoosing = (within: HTMLElement): boolean => within.querySelector('.choice') !== null;

const asksOf = ({ sha, proof }: Card): string => JSON.stringify([sha, proof.versions?.all]);

function nodeOf(card: Card): HTMLElement {
  const made = JSON.stringify(card);
  const asks = asksOf(card);
  const before = nodes.get(keyOf(card));
  if (before && (before.made === made || (before.asks === asks && isChoosing(before.node)))) return before.node;
  const node = cardNode(card, actions);
  showRefusal(node, refusals.get(commitOf(card)));
  nodes.set(keyOf(card), { made, asks, node });
  return node;
}

function seenSoFar(): Element[] {
  const middle = feed.getBoundingClientRect().top + feed.clientHeight / 2;
  return [...feed.querySelectorAll('.card')].filter((node) => node.getBoundingClientRect().top < middle);
}

function endOfFeed(): HTMLElement[] {
  if (!shown) return [];
  if (shown.left > 0) return [loadingNotice(shown)];
  return shown.missing > 0 ? [notice(`${shown.missing} did not load`, 'GitHub took too long or answered with an error.', { label: 'Try again', run: () => void load() })] : [];
}

function fill(wanted: HTMLElement[]): void {
  for (const node of feed.querySelectorAll(':scope > *')) if (!wanted.some((one) => one === node)) node.remove();
  wanted.forEach((node, i) => { if (feed.children[i] !== node) feed.insertBefore(node, feed.children[i] ?? null); });
}

function openLinked(): void {
  const card = shown?.feed.ready.find(({ repo, number }) => `${repo}/${number}` === linked);
  if (!card || decide.isDecided(card)) return;
  linked = '';
  nodeOf(card).scrollIntoView({ block: 'start', behavior: 'instant' });
}

function draw(): void {
  const stay = seenSoFar();
  drawn += 1;
  const checking = open(shown?.feed.checking);
  const placeOf = (node: Element): number => (stay.includes(node) ? stay.indexOf(node) : stay.length);
  const entries = open(shown?.feed.ready).map((card) => ({ card, node: nodeOf(card) })).toSorted((a, b) => placeOf(a.node) - placeOf(b.node));
  entries.forEach(({ node }, i) => placeCard(node, `${i + 1} of ${entries.length}`));
  fill([...entries.map(({ node }) => node), ...endOfFeed(), ...(checking.length > 0 ? [checkingNode(checking)] : [])]);
  if (stay.length === 0) feed.scrollTop = 0;
  openLinked();
  showList(feed, entries, count);
  showEmpty();
}

function failed(why: string): void {
  if (shown) report({ ok: false, message: `Couldn't refresh. ${why}` });
  else feed.replaceChildren(notice("Couldn't load the pull requests", why, { label: 'Try again', run: () => void load() }));
  lookAround(feed);
}

async function loadNow(): Promise<string | null> {
  const loaded = await loadCards((url, init) => fetch(url, init), { known: shown ? [...shown.feed.ready, ...shown.feed.checking] : [], onPart: (part) => show({ ...part, missing: 0 }) });
  if (loaded.kind === 'login') location.reload();
  if (loaded.kind === 'failed') failed(loaded.why);
  if (loaded.kind !== 'cards') return null;
  const { feed: { ready, checking }, missing } = loaded;
  show({ feed: { ready, checking }, missing, left: 0 });
  const still = new Set(ready.map(keyOf));
  if (missing === 0) {
    if (linked) say(`${linked} isn't waiting for you.`, 3 * UNDO_MS);
    linked = '';
  }
  nodes = new Map([...nodes].filter(([key]) => still.has(key)));
  return loaded.build;
}

function load(): Promise<string | null> {
  loading ??= loadNow().finally(() => { loading = null; });
  return loading;
}

async function resume(): Promise<void> {
  if (!toast.hidden || document.querySelector('dialog[open]') || isChoosing(feed)) return;
  const live = await load();
  if (live && live !== build) location.reload();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void resume();
});

window.addEventListener('hashchange', () => {
  linked = location.hash.slice(1);
  openLinked();
});

lookAround(feed);
await load();
const offer = await notificationOffer(report).catch(() => null);
if (offer) feed.before(offer);
