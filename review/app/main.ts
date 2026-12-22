import { cardNode, verbOf, type CardActions } from './card-view.ts';
import { loadCards, shortName, type FeedCard, type Loaded } from './cards.ts';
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

let loadedNow: Extract<Loaded, { kind: 'cards' }> | null = null;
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

const cardsIn = (name: View): FeedCard[] => (loadedNow?.cards ?? []).filter((card) => !decide.isDecided(card) && (card.held === null) === (name === 'now'));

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
  dialog.returnValue = '';
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'send') return;
    send(about ? `${about}: ${reasonBox.value}` : reasonBox.value);
    reasonBox.value = '';
  }, { once: true });
  dialog.showModal();
}

function progress(done: number, total: number): void {
  const loading = feed.querySelector('.loading');
  if (loading) loading.textContent = `Loaded ${done} of ${total} pull requests`;
}

function show(loaded: Extract<Loaded, { kind: 'cards' }>): void {
  find(dialog, '.where', HTMLElement).textContent = WHERE[loaded.sendBack];
  loadedNow = loaded;
  views.hidden = false;
  showView(view);
}

function count(name: View, open: number): void {
  find(tabOf(name), '.counter', HTMLElement).textContent = String(open);
}

function showView(name: View): void {
  view = name;
  drawn += 1;
  for (const one of VIEWS) {
    tabOf(one).ariaPressed = String(one === name);
    count(one, cardsIn(one).length);
  }
  const cards = cardsIn(name);
  const missing = loadedNow?.missing ?? 0;
  const gap = missing > 0 ? [notice(`${missing} did not load`, 'GitHub took too long or answered with an error.', { label: 'Try again', run: () => void load() })] : [];
  const nodes = cards.map((card, i) => ({ card, node: cardNode(card, `${i + 1} of ${cards.length}`, actions) }));
  feed.replaceChildren(...nodes.map(({ node }) => node), ...gap);
  showList(feed, nodes, (open) => count(name, open));
  showEmpty();
}

async function load(): Promise<string | null> {
  const loaded = await loadCards((url, init) => fetch(url, init), progress);
  if (loaded.kind === 'login') location.reload();
  if (loaded.kind === 'failed') feed.replaceChildren(notice("Couldn't load the pull requests", loaded.why, { label: 'Try again', run: () => void load() }));
  if (loaded.kind !== 'cards') return null;
  show(loaded);
  return loaded.build;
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
