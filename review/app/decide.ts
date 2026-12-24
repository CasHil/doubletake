import { z } from 'zod/mini';
import type { State } from '../shared/card.ts';
import { keyOf, type Fetch, type PrRef } from './cards.ts';

export const UNDO_MS = 4000;

const outcome = z.object({ ok: z.boolean(), message: z.string(), stale: z.optional(z.boolean()) });
export type Outcome = z.infer<typeof outcome>;

type Body = { action: 'merge'; sha: string; base: string } | { action: 'sendback'; sha: string; reason: string };
type BringBack = () => void;

export interface Decision {
  pr: PrRef & { state: State };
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
  isDecided: (pr: PrRef & { sha: string; state: State; sentBack: boolean }) => boolean;
}

export function decider(fetcher: Fetch, { say, report, reload }: Screen): Decider {
  const decided = new Map<string, { sha: string; state: State; sentBack: boolean }>();
  const send = async ({ pr, body }: Decision, bringBack: BringBack): Promise<void> => {
    const result = await postJson(fetcher, `/api/prs/${pr.number}`, { ...body, repo: pr.repo });
    report(result);
    if (!result.ok) bringBack();
    else if (body.action === 'sendback') decided.set(keyOf(pr), { sha: body.sha, state: pr.state, sentBack: true });
    if (result.stale || (result.ok && body.action === 'merge')) reload();
  };
  const begin = ({ pr, body, setAside }: Decision): BringBack => {
    decided.set(keyOf(pr), { sha: body.sha, state: pr.state, sentBack: false });
    const putBack = setAside();
    return () => {
      decided.delete(keyOf(pr));
      putBack();
    };
  };
  return {
    isDecided: (pr) => {
      const then = decided.get(keyOf(pr));
      return then?.sha === pr.sha && !(then.sentBack && pr.sentBack) && (pr.state !== 'blocked' || then.state === 'blocked');
    },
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
        bringBack();
      });
    },
  };
}
