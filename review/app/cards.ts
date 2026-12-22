import { card as cardSchema, heldBack, listing, type Card, type Verdict } from '../shared/card.ts';

const TIMEOUT_MS = 20_000;
const AT_ONCE = 6;
const RETRY_AFTER_MS = [500, 2000];
const COUNTED: Record<Verdict, string> = { pass: 'proven', fail: 'failed', unchecked: 'unchecked' };
const RANK = ['ready', 'waiting', 'blocked'];

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface FeedCard extends Card {
  stack: { at: number; of: number } | null;
  held: string | null;
}

export type PrRef = Pick<Card, 'repo' | 'number'>;

export type Loaded =
  | { kind: 'cards'; cards: FeedCard[]; missing: number; build: string }
  | { kind: 'login' }
  | { kind: 'failed'; why: string };

export interface Part {
  cards: FeedCard[];
  left: number;
  total: number;
}

interface Loading {
  known?: Card[];
  onPart?: (part: Part) => void;
  pause?: (ms: number) => Promise<void>;
}

type Answer = { kind: 'answer'; status: number; body: unknown } | { kind: 'login' } | { kind: 'dropped' };
type Ask = (url: string) => Promise<Answer>;
type Read = Card | 'gone' | null;

export const keyOf = ({ repo, number }: PrRef): string => `${repo}#${number}`;

export const shortName = ({ repo, number }: PrRef): string => `${repo.split('/')[1]} #${number}`;

export function countsOf({ proof }: Card): string {
  const verdicts = proof.criteria.map(({ verdict }) => verdict);
  return (['pass', 'fail', 'unchecked'] as const).flatMap((verdict) => {
    const count = verdicts.filter((one) => one === verdict).length;
    return count > 0 ? [`${count} ${COUNTED[verdict]}`] : [];
  }).join(', ');
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

function parsed(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

async function askOnce(fetcher: Fetch, url: string): Promise<Answer> {
  try {
    const response = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'manual' });
    if (response.type === 'opaqueredirect') return { kind: 'login' };
    return { kind: 'answer', status: response.status, body: parsed(await response.text()) };
  } catch {
    return { kind: 'dropped' };
  }
}

async function ask(fetcher: Fetch, url: string, pause: (ms: number) => Promise<void>): Promise<Answer> {
  for (const ms of RETRY_AFTER_MS) {
    const answer = await askOnce(fetcher, url);
    if (answer.kind !== 'dropped') return answer;
    await pause(ms);
  }
  return askOnce(fetcher, url);
}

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

async function readCard(asking: Ask, { repo, number }: PrRef): Promise<Read> {
  const answer = await asking(`/api/prs/${number}?repo=${encodeURIComponent(repo)}`);
  if (answer.kind !== 'answer') return null;
  if (answer.status === 404) return 'gone';
  return answer.status === 200 ? (cardSchema.safeParse(answer.body).data ?? null) : null;
}

const cardsOf = (read: Iterable<Read>): Card[] => [...read].filter((one) => one !== null && one !== 'gone');

async function readAll(asking: Ask, prs: PrRef[], onRead: (read: Map<PrRef, Read>) => void): Promise<Map<PrRef, Read>> {
  const read = new Map<PrRef, Read>();
  const queue = prs.values();
  const work = async (): Promise<void> => {
    for (const pr of queue) {
      read.set(pr, await readCard(asking, pr));
      onRead(read);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return read;
}

function whyNot({ status, body }: Extract<Answer, { kind: 'answer' }>): string {
  if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string') return body.message;
  return status === 200 ? "The app's answer made no sense. Close the app and open it again." : `The app answered ${status}.`;
}

export async function loadCards(fetcher: Fetch, { known = [], onPart = () => {}, pause = wait }: Loading = {}): Promise<Loaded> {
  const asking: Ask = (url) => ask(fetcher, url, pause);
  const answer = await asking('/api/prs');
  if (answer.kind === 'login') return answer;
  if (answer.kind === 'dropped') return { kind: 'failed', why: 'The connection failed or took too long.' };
  const { data } = listing.safeParse(answer.body);
  if (!data) return { kind: 'failed', why: whyNot(answer) };
  const shown = new Map(known.map((card) => [keyOf(card), card]));
  const share = (read: Map<PrRef, Read>): void => {
    const older = data.prs.filter((pr) => !read.has(pr)).map((pr) => shown.get(keyOf(pr)) ?? null);
    onPart({ cards: arrange(cardsOf([...read.values(), ...older])), left: data.prs.length - read.size, total: data.prs.length });
  };
  share(new Map());
  const read = await readAll(asking, data.prs, share);
  const inOrder = data.prs.map((pr) => read.get(pr) ?? null);
  return { kind: 'cards', cards: arrange(cardsOf(inOrder)), missing: inOrder.filter((one) => one === null).length, build: data.build };
}
