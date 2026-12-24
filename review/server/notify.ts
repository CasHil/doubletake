import type { Card } from '../shared/card.ts';
import { cardFor, openPrs, type App } from './feed.ts';
import { mergeApproved } from './merge.ts';
import { announce, loadVapidKeys, vapidHeaders, type ListingStore } from './push.ts';

export interface Notifier extends App {
  store: ListingStore;
  contact: string;
  post: (endpoint: string, headers: Record<string, string>) => Promise<number>;
}

async function openCards(app: App): Promise<{ cards: Card[]; missing: string[] }> {
  const cards: Card[] = [];
  const missing: string[] = [];
  for (const target of await openPrs(app)) {
    try {
      const card = await cardFor(app, target);
      if (card) cards.push(card);
    } catch {
      missing.push(`#${target.number} did not load.`);
    }
  }
  return { cards, missing };
}

export async function notify(app: Notifier): Promise<string[]> {
  const keys = await loadVapidKeys(app.store);
  const { cards, missing } = await openCards(app);
  const merged = await mergeApproved(app, cards);
  const send = async (endpoint: string): Promise<number> => app.post(endpoint, await vapidHeaders(endpoint, { keys, contact: app.contact }));
  const { fresh, sent, retry } = await announce(cards, app.store, send);
  return [...missing, ...merged.map(({ message }) => message), `${fresh} newly ready, ${sent} notifications sent${retry ? ', will retry' : ''}.`];
}
