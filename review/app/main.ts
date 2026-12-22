import { cardNode, placeCard, verbOf, type CardActions } from './card-view.ts';
import { keyOf, loadCards, shortName, type FeedCard, type Part } from './cards.ts';
import { decider, UNDO_MS, type Outcome } from './decide.ts';
import { button, buzz, calm, el, find } from './dom.ts';
import { showList } from './list.ts';
import { notificationOffer } from './notify.ts';
import { leave } from './swipe.ts';

document.documentElement.dataset['started'] = 'yes';

const feed = find(document, '#feed', HTMLElement);
const toast = find(document, '#toast', HTMLElement);
const dialog = find(document, '#send-back', HTMLDialogElement);
const reasonBox = find(dialog, 'textarea', HTMLTextAreaElement);
const build = find(document, 'meta[name="build"]', HTMLMetaElement).content;
type View = 'now' | 'later';
const VIEWS: View[] = ['now', 'later'];
const views = find(document, '#views', HTMLElement);
const tabOf = (name: View): HTMLElement => find(views, `[data-view="${name}"]`, HTMLElement);
const WHERE = { comment: 'Posted as a comment on the pull request.', dispatch: "Sent to your automation. It isn't posted on the pull request." };

interface Shown extends Part {
  missing: number;
}

let shown: Shown | null = null;
let loading: Promise<string | null> | null = null;
let nodes = new Map<string, { made: string; node: HTMLElement }>();
let view: View = 'now';
let drawn = 0;
let hideToast: ReturnType<typeof setTimeout> | undefined;

function say(text: string, undo?: () => void): void {
  clearTimeout(hideToast);
  const undoButton = undo ? button('undo', ['Undo'], () => { toast.hidden = true; undo(); }) : null;
  toast.replaceChildren(el('span', { textContent: text }), ...(undoButton ? [undoButton] : []));
  toast.hidden = false;
}

function report(result: Outcome): void {
  say(result.message);
  hideToast = setTimeout(() => { toast.hidden = true; }, result.ok ? UNDO_MS : 3 * UNDO_MS);
  if (result.ok) buzz(15);
}

const notice = (title: string, text: string, next?: { label: string; run: () => void }): HTMLElement =>
  el('section', { className: 'message' }, [el('h1', { textContent: title }), el('p', { textContent: text }), next ? button('action', [next.label], next.run) : null]);

const cardsIn = (name: View): FeedCard[] => (shown?.cards ?? []).filter((card) => !decide.isDecided(card) && (card.held === null) === (name === 'now'));

const loadingNotice = ({ left, total }: Part): HTMLElement =>
  el('section', { className: 'message' }, [el('p', { className: 'loading', role: 'status', textContent: `Loaded ${total - left} of ${total} pull requests` })]);

function emptyNotice(): HTMLElement {
  if (view === 'later') return notice('Nothing is waiting', 'Every open pull request is in For you.');
  const later = cardsIn('later').length;
  if (later === 0) return notice('Nothing to review', 'New pull requests show up here once they are ready for you.');
  return notice('Nothing needs you', `${later === 1 ? '1 pull request is' : `${later} pull requests are`} not ready for you yet.`, { label: 'See why', run: () => showView('later') });
}

function showEmpty(): void {
  if (feed.querySelector('.card, .message')) return;
  feed.replaceChildren(emptyNotice());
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
    if (drawn !== drawnThen) showView(view);
    if (drawn !== drawnThen || node.isConnected) return;
    feed.querySelector('.message')?.remove();
    feed.insertBefore(node, next?.isConnected ? next : null);
    node.scrollIntoView({ block: 'start', behavior: calm() ? 'instant' : 'smooth' });
  };
}

const decide = decider((url, init) => fetch(url, init), { say, report, reload: () => void load() });

const actions: CardActions = {
  merge: (node, card) => decide.afterUndo({
    pr: card,
    body: { action: 'merge', sha: card.sha, base: card.base },
    doing: `${verbOf(card) === 'Merge' ? 'Merging' : 'Approving'} ${shortName(card)}`,
    setAside: () => setAside(node, 'right'),
  }),
  sendBack: (node, card, about) => askReason(card, about, (reason) => void decide.now({
    pr: card,
    body: { action: 'sendback', sha: card.sha, reason },
    doing: `Sending ${shortName(card)} back`,
    setAside: () => setAside(node, 'left'),
  })),
};

function askReason(card: FeedCard, about: string | null, send: (reason: string) => void): void {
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
  views.hidden = false;
  showView(view);
}

function count(name: View, open: number): void {
  find(tabOf(name), '.counter', HTMLElement).textContent = String(open);
}

function nodeOf(card: FeedCard): HTMLElement {
  const made = JSON.stringify({ ...card, stack: null });
  const before = nodes.get(keyOf(card));
  if (before?.made === made) return before.node;
  const node = cardNode(card, actions);
  nodes.set(keyOf(card), { made, node });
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

function showView(name: View): void {
  const stay = name === view ? seenSoFar() : [];
  view = name;
  drawn += 1;
  for (const one of VIEWS) {
    tabOf(one).ariaPressed = String(one === name);
    count(one, cardsIn(one).length);
  }
  const placeOf = (node: Element): number => (stay.includes(node) ? stay.indexOf(node) : stay.length);
  const entries = cardsIn(name).map((card) => ({ card, node: nodeOf(card) })).toSorted((a, b) => placeOf(a.node) - placeOf(b.node));
  entries.forEach(({ card, node }, i) => placeCard(node, card, `${i + 1} of ${entries.length}`));
  fill([...entries.map(({ node }) => node), ...endOfFeed()]);
  if (stay.length === 0) feed.scrollTop = 0;
  showList(feed, entries, (open) => count(name, open));
  showEmpty();
}

function failed(why: string): void {
  if (shown) report({ ok: false, message: `Couldn't refresh. ${why}` });
  else feed.replaceChildren(notice("Couldn't load the pull requests", why, { label: 'Try again', run: () => void load() }));
}

async function loadNow(): Promise<string | null> {
  const loaded = await loadCards((url, init) => fetch(url, init), { known: shown?.cards ?? [], onPart: (part) => show({ ...part, missing: 0 }) });
  if (loaded.kind === 'login') location.reload();
  if (loaded.kind === 'failed') failed(loaded.why);
  if (loaded.kind !== 'cards') return null;
  show({ cards: loaded.cards, missing: loaded.missing, left: 0, total: loaded.cards.length });
  const open = new Set(loaded.cards.map(keyOf));
  nodes = new Map([...nodes].filter(([key]) => open.has(key)));
  return loaded.build;
}

function load(): Promise<string | null> {
  loading ??= loadNow().finally(() => { loading = null; });
  return loading;
}

async function resume(): Promise<void> {
  if (!toast.hidden || document.querySelector('dialog[open]')) return;
  const live = await load();
  if (live && live !== build) location.reload();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void resume();
});

for (const name of VIEWS) tabOf(name).addEventListener('click', () => showView(name));

await load();
const offer = await notificationOffer(report).catch(() => null);
if (offer) feed.before(offer);
