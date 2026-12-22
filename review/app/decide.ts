import { z } from 'zod/mini';
import { keyOf, type Fetch, type PrRef } from './cards.ts';

export const UNDO_MS = 4000;

const outcome = z.object({ ok: z.boolean(), message: z.string(), stale: z.optional(z.boolean()) });
export type Outcome = z.infer<typeof outcome>;

type Body = { action: 'merge'; sha: string } | { action: 'sendback'; sha: string; reason: string };
type BringBack = () => void;

export interface Decision {
  pr: PrRef;
  body: Body;
  doing: string;
  setAside: () => BringBack;
}

export interface Screen {
  say: (text: string, undo?: () => void) => void;
  report: (result: Outcome) => void;
  reload: () => void;
}

export async function postJson(fetcher: Fetch, url: string, body: object): Promise<Outcome> {
  const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const response = await fetcher(url, init).catch(() => null);
  if (!response) return { ok: false, message: 'No connection. Try again.' };
  const answer: unknown = await response.json().catch(() => null);
  return outcome.safeParse(answer).data ?? { ok: false, message: `The app answered ${response.status}.` };
}

export interface Decider {
  now: (decision: Decision) => Promise<void>;
  afterUndo: (decision: Decision) => void;
  isPending: (pr: PrRef) => boolean;
}

export function decider(fetcher: Fetch, { say, report, reload }: Screen): Decider {
  const pending = new Set<string>();
  const send = async ({ pr, body }: Decision, bringBack: BringBack): Promise<void> => {
    const result = await postJson(fetcher, `/api/prs/${pr.number}`, { ...body, repo: pr.repo });
    pending.delete(keyOf(pr));
    report(result);
    if (!result.ok) bringBack();
    if (result.stale) reload();
  };
  const begin = ({ pr, setAside }: Decision): BringBack => {
    pending.add(keyOf(pr));
    return setAside();
  };
  return {
    isPending: (pr) => pending.has(keyOf(pr)),
    now: async (decision) => {
      const bringBack = begin(decision);
      say(decision.doing);
      await send(decision, bringBack);
    },
    afterUndo: (decision) => {
      const bringBack = begin(decision);
      const timer = setTimeout(() => {
        say(decision.doing);
        void send(decision, bringBack);
      }, UNDO_MS);
      say(decision.doing, () => {
        clearTimeout(timer);
        pending.delete(keyOf(decision.pr));
        bringBack();
      });
    },
  };
}
