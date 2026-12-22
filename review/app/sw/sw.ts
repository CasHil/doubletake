import { loadCards, shortName } from '../cards.ts';

function serviceWorker(scope: typeof self): ServiceWorkerGlobalScope {
  if (scope instanceof ServiceWorkerGlobalScope) return scope;
  throw new Error('This script only runs as a service worker.');
}

const worker = serviceWorker(self);

async function text(): Promise<string> {
  const loaded = await loadCards((url, init) => fetch(url, init));
  const ready = loaded.kind === 'cards' ? loaded.cards.filter((card) => card.state === 'ready' && !card.sentBack) : [];
  const [first] = ready;
  if (!first) return 'A pull request is ready to review.';
  return ready.length === 1 ? `${shortName(first)}: ${first.title}` : `${ready.length} pull requests are ready to review.`;
}

const announce = async (): Promise<void> =>
  worker.registration.showNotification('Ready to review', { body: await text(), icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'ready' });

async function openApp(): Promise<void> {
  const [open] = await worker.clients.matchAll({ type: 'window' });
  await (open ? open.focus() : worker.clients.openWindow('/'));
}

worker.addEventListener('push', (event) => event.waitUntil(announce()));

worker.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openApp());
});
