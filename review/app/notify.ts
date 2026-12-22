import { z } from 'zod/mini';
import { postJson, type Outcome } from './decide.ts';
import { button, el } from './dom.ts';

const ANSWERED = 'doubletake-notifications';
const pushKey = z.object({ key: z.string() });

async function subscribe(registration: ServiceWorkerRegistration): Promise<Outcome> {
  const response = await fetch('/api/push');
  const { data } = pushKey.safeParse(await response.json().catch(() => null));
  if (!data) return { ok: false, message: 'Notifications are not set up yet.' };
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: data.key });
  return postJson(fetch, '/api/push', subscription.toJSON());
}

async function turnOn(registration: ServiceWorkerRegistration): Promise<Outcome> {
  if ((await Notification.requestPermission()) !== 'granted') return { ok: false, message: 'Notifications are blocked for this app.' };
  return subscribe(registration).catch((): Outcome => ({ ok: false, message: "Couldn't turn on notifications." }));
}

function offer(registration: ServiceWorkerRegistration, report: (result: Outcome) => void): HTMLElement {
  const answered = (): void => {
    localStorage.setItem(ANSWERED, 'yes');
    node.remove();
  };
  const node = el('aside', { className: 'offer', ariaLabel: 'Notifications' }, [
    el('p', { textContent: 'Get a notification when a PR is ready?' }),
    button('quiet', ['Not now'], answered),
    button('quiet strong', ['Turn on'], () => {
      answered();
      void turnOn(registration).then(report);
    }),
  ]);
  return node;
}

export async function notificationOffer(report: (result: Outcome) => void): Promise<HTMLElement | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const registration = await navigator.serviceWorker.register('/sw.js');
  if (Notification.permission === 'granted' && !(await registration.pushManager.getSubscription())) await subscribe(registration);
  return Notification.permission === 'default' && !localStorage.getItem(ANSWERED) ? offer(registration, report) : null;
}
