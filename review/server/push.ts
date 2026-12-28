import { z } from 'zod';
import type { Card } from '../shared/card.ts';
import type { Target } from './github.ts';
import type { Store } from './feed.ts';

const HALF_DAY_S = 12 * 60 * 60;
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };
const GONE = new Set([404, 410]);
export const SUBSCRIPTION = 'sub:';
const ANNOUNCED = 'announced';
export const VAPID_PUBLIC = 'vapid:public';
export const VAPID_PRIVATE = 'vapid:private';

export interface VapidKeys {
  publicKey: string;
  privateJwk: JsonWebKey;
}

export interface ListingStore extends Store {
  list: (prefix: string) => Promise<{ key: string; value: string | null }[]>;
}

type Send = (endpoint: string) => Promise<number>;

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

const encoded = (value: unknown): string => b64url(new TextEncoder().encode(JSON.stringify(value)));

export async function newVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify']);
  return {
    publicKey: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)),
    privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
  };
}

const privateKey = z.object({ kty: z.string(), crv: z.string(), x: z.string(), y: z.string(), d: z.string() });

export async function loadVapidKeys(store: Pick<Store, 'get'>): Promise<VapidKeys> {
  const [publicKey, secret] = await Promise.all([store.get(VAPID_PUBLIC), store.get(VAPID_PRIVATE)]);
  if (!publicKey || !secret) throw new Error('No notification keys yet: run the setup first.');
  return { publicKey, privateJwk: privateKey.parse(JSON.parse(secret)) };
}

interface Signing {
  keys: VapidKeys;
  contact: string;
  now?: number;
}

export async function vapidHeaders(endpoint: string, { keys, contact, now = Date.now() }: Signing): Promise<Record<string, string>> {
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + HALF_DAY_S, sub: contact };
  const unsigned = `${encoded({ typ: 'JWT', alg: 'ES256' })}.${encoded(claims)}`;
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, ECDSA, false, ['sign']);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  return { authorization: `vapid t=${unsigned}.${b64url(signature)}, k=${keys.publicKey}`, ttl: String(2 * HALF_DAY_S), urgency: 'normal' };
}

const subscribed = z.object({ endpoint: z.url({ protocol: /^https$/ }) });

export async function subscribe(store: Pick<Store, 'put'>, body: unknown): Promise<boolean> {
  const { data } = subscribed.safeParse(body);
  if (!data) return false;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data.endpoint));
  await store.put(SUBSCRIPTION + b64url(digest), JSON.stringify(data));
  return true;
}

const transient = (status: number): boolean => status === 0 || status === 429 || status >= 500;

const endpointIn = (value: string | null): string => subscribed.parse(JSON.parse(value ?? 'null')).endpoint;

interface Announced {
  fresh: number;
  sent: number;
  retry: boolean;
}

export async function announce({ cards, missing = [] }: { cards: Card[]; missing?: Target[] }, store: ListingStore, send: Send): Promise<Announced> {
  const before = new Set(z.array(z.string()).parse(JSON.parse((await store.get(ANNOUNCED)) ?? '[]')));
  const ready = cards.filter(({ place }) => place === 'ready').map((card) => `${card.repo}#${card.number}@${card.sha}${card.cameBack ? ` ${card.seen}` : ''}`);
  const fresh = ready.filter((commit) => !before.has(commit)).length;
  if (fresh === 0) return { fresh, sent: 0, retry: false };
  const stillKnown = [...before].filter((commit) => missing.some(({ repo, number }) => commit.startsWith(`${repo}#${number}@`)));
  const phones = await store.list(SUBSCRIPTION);
  const results = await Promise.all(phones.map(async ({ key, value }) => ({ key, status: await send(endpointIn(value)).catch(() => 0) })));
  await Promise.all(results.filter(({ status }) => GONE.has(status)).map(({ key }) => store.delete(key)));
  const retry = results.some(({ status }) => transient(status));
  if (!retry) await store.put(ANNOUNCED, JSON.stringify([...ready, ...stillKnown]));
  return { fresh, sent: results.filter(({ status }) => status >= 200 && status < 300).length, retry };
}
