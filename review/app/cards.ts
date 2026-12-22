import { card as cardSchema, heldBack, listing, type Card, type Listing, type Verdict } from '../shared/card.ts';

const TIMEOUT_MS = 20_000;
const AT_ONCE = 6;
const COUNTED: Record<Verdict, string> = { pass: 'proven', fail: 'failed', unchecked: 'unchecked' };
const RANK = ['ready', 'waiting', 'blocked'];

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface FeedCard extends Card {
  stack: { at: number; of: number } | null;
  held: string | null;
}

export type PrRef = Pick<Card, 'repo' | 'number'>;

export type Loaded =
  | { kind: 'cards'; cards: FeedCard[]; missing: number; build: string; sendBack: Listing['sendBack'] }
  | { kind: 'login' }
  | { kind: 'failed'; why: string };

type Progress = (done: number, total: number) => void;

export const keyOf = ({ repo, number }: PrRef): string => `${repo}#${number}`;

export const shortName = ({ repo, number }: PrRef): string => `${repo.split('/')[1]} #${number}`;

export function countsOf({ proof }: Card): string {
  const verdicts = proof.criteria.map(({ verdict }) => verdict);
  return (['pass', 'fail', 'unchecked'] as const).flatMap((verdict) => {
    const count = verdicts.filter((one) => one === verdict).length;
    return count > 0 ? [`${count} ${COUNTED[verdict]}`] : [];
  }).join(', ');
}

const get = (fetcher: Fetch, url: string): Promise<Response | null> =>
  fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'manual' }).catch(() => null);

function chainOf(start: Card, byHead: Map<string, Card>): Card[] {
  const chain = [start];
  const below = (card: Card): Card | undefined => byHead.get(`${card.repo}:${card.base}`);
  for (let next = below(start); next && !chain.includes(next); next = below(next)) chain.unshift(next);
  return chain;
}

function inStackOrder(cards: Card[]): FeedCard[] {
  const byHead = new Map(cards.map((card) => [`${card.repo}:${card.head}`, card]));
  const chains = new Map(cards.map((card) => [card, chainOf(card, byHead)]));
  const heightOf = (card: Card): number => chains.get(card)?.length ?? 1;
  const stacks = Map.groupBy(cards, (card) => chains.get(card)?.[0] ?? card);
  return [...stacks.values()].flatMap((stack) => {
    const bottomFirst = stack.toSorted((a, b) => heightOf(a) - heightOf(b));
    return bottomFirst.map((card, i) => ({ ...card, held: heldBack(card), stack: stack.length > 1 ? { at: i + 1, of: stack.length } : null }));
  });
}

const rank = (card: Card): number => (card.sentBack ? RANK.length : RANK.indexOf(card.state));
const decided = (card: Card): boolean => card.approved && card.state !== 'blocked';

export function arrange(cards: Card[]): FeedCard[] {
  return inStackOrder(cards.toSorted((a, b) => rank(a) - rank(b))).filter((card) => !decided(card));
}

async function readCard(fetcher: Fetch, { repo, number }: PrRef): Promise<Card | 'gone' | null> {
  const response = await get(fetcher, `/api/prs/${number}?repo=${encodeURIComponent(repo)}`);
  if (response?.status === 404) return 'gone';
  return response?.ok ? (cardSchema.safeParse(await response.json().catch(() => null)).data ?? null) : null;
}

async function readAll(fetcher: Fetch, prs: PrRef[], onProgress: Progress): Promise<(Card | 'gone' | null)[]> {
  const read: (Card | 'gone' | null)[] = [];
  const queue = prs.entries();
  const work = async (): Promise<void> => {
    for (const [i, pr] of queue) {
      read[i] = await readCard(fetcher, pr);
      onProgress(Object.keys(read).length, prs.length);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return read;
}

async function whyNot(response: Response | null): Promise<Loaded> {
  if (response?.type === 'opaqueredirect') return { kind: 'login' };
  if (!response) return { kind: 'failed', why: 'The connection failed or took too long.' };
  const answer: unknown = await response.json().catch(() => null);
  const message = answer && typeof answer === 'object' && 'message' in answer ? answer.message : null;
  return { kind: 'failed', why: typeof message === 'string' ? message : `The app answered ${response.status}.` };
}

export async function loadCards(fetcher: Fetch, onProgress: Progress = () => {}): Promise<Loaded> {
  const response = await get(fetcher, '/api/prs');
  const listed = response?.ok ? listing.safeParse(await response.clone().json().catch(() => null)).data : undefined;
  if (!listed) return whyNot(response);
  onProgress(0, listed.prs.length);
  const read = await readAll(fetcher, listed.prs, onProgress);
  const cards = read.filter((one) => one !== null && one !== 'gone');
  return { kind: 'cards', cards: arrange(cards), missing: read.filter((one) => one === null).length, build: listed.build, sendBack: listed.sendBack };
}
