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
const WHERE = { comment: 'Posted as a comment on the pull request.', dispatch: "Sent to your automation. It isn't posted on the pull request." };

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

const notice = (title: string, text: string, retry?: () => void): HTMLElement =>
  el('section', { className: 'message' }, [el('h1', { textContent: title }), el('p', { textContent: text }), retry ? button('action', ['Try again'], retry) : null]);

function showEmpty(): void {
  if (feed.querySelector('.card, .message')) return;
  feed.replaceChildren(notice('Nothing to review', 'New pull requests show up here when they open.'));
}

function setAside(node: HTMLElement, direction: 'left' | 'right'): () => void {
  const focused = node.contains(document.activeElement);
  const next = node.nextElementSibling ?? node.previousElementSibling;
  const stay = leave(node, direction, () => {
    node.remove();
    showEmpty();
    if (focused && next instanceof HTMLElement) next.focus({ preventScroll: true });
  });
  return () => {
    stay();
    if (node.isConnected) return;
    feed.querySelector('.message')?.remove();
    feed.insertBefore(node, next?.isConnected ? next : null);
    node.scrollIntoView({ block: 'start', behavior: calm() ? 'instant' : 'smooth' });
  };
}

const decide = decider((url, init) => fetch(url, init), { say, report, reload: () => void load() });

const actions: CardActions = {
  merge: (node, card) => decide.afterUndo({
    pr: card,
    body: { action: 'merge', sha: card.sha },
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
  const cards = loaded.cards.filter((card) => !decide.isPending(card));
  const gap = loaded.missing > 0 ? [notice(`${loaded.missing} did not load`, 'GitHub took too long or answered with an error.', () => void load())] : [];
  const nodes = cards.map((card, i) => ({ card, node: cardNode(card, `${i + 1} of ${cards.length}`, actions) }));
  feed.replaceChildren(...nodes.map(({ node }) => node), ...gap);
  showList(feed, nodes);
  showEmpty();
}

async function load(): Promise<string | null> {
  const loaded = await loadCards((url, init) => fetch(url, init), progress);
  if (loaded.kind === 'login') location.reload();
  if (loaded.kind === 'failed') feed.replaceChildren(notice("Couldn't load the pull requests", loaded.why, () => void load()));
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

await load();
const offer = await notificationOffer(report).catch(() => null);
if (offer) feed.before(offer);
