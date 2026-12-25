import { z } from 'zod/mini';
import { keyOf, type Fetch, type PrRef } from './cards.ts';

export const UNDO_MS = 4000;

const refusal = z.object({ why: z.string(), url: z.string() });
const outcome = z.object({ ok: z.boolean(), message: z.string(), stale: z.optional(z.boolean()), refused: z.optional(refusal) });
export type Refusal = z.infer<typeof refusal>;
export type Outcome = z.infer<typeof outcome>;

type Body = { action: 'merge'; sha: string; base: string; seen: string } | { action: 'sendback'; sha: string; reason: string };
type BringBack = (refused?: Refusal) => void;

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
  const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true };
  const response = await fetcher(url, init).catch(() => null);
  if (!response) return { ok: false, message: 'No connection. Try again.' };
  const answer: unknown = await response.json().catch(() => null);
  return outcome.safeParse(answer).data ?? { ok: false, message: `The app answered ${response.status}.` };
}

export interface Decider {
  now: (decision: Decision) => Promise<void>;
  afterUndo: (decision: Decision) => void;
  isDecided: (pr: PrRef & { sha: string }) => boolean;
  sendWaiting: () => void;
}

export function decider(fetcher: Fetch, { say, report, reload }: Screen): Decider {
  const decided = new Map<string, string>();
  const waiting = new Map<Decision, () => void>();
  let offered: Decision | null = null;
  const held: string[] = [];
  const tell = (result: Outcome): void => {
    if (offered) held.push(...(result.ok ? [] : [result.message]));
    else report({ ok: result.ok && held.length === 0, message: [...held.splice(0), result.message].join(' ') });
  };
  const send = async ({ pr, body }: Decision, bringBack: BringBack): Promise<void> => {
    const result = await postJson(fetcher, `/api/prs/${pr.number}`, { ...body, repo: pr.repo });
    tell(result);
    if (!result.ok) bringBack(result.refused);
    if (result.stale || (result.ok && body.action === 'merge')) reload();
  };
  const begin = ({ pr, body, setAside }: Decision): BringBack => {
    decided.set(keyOf(pr), body.sha);
    const putBack = setAside();
    return (refused) => {
      decided.delete(keyOf(pr));
      putBack(refused);
    };
  };
  const isDecided = (pr: PrRef & { sha: string }): boolean => decided.get(keyOf(pr)) === pr.sha;
  return {
    isDecided,
    sendWaiting: () => { for (const start of waiting.values()) start(); },
    now: async (decision) => {
      if (isDecided({ ...decision.pr, sha: decision.body.sha })) return;
      const bringBack = begin(decision);
      say(decision.doing);
      await send(decision, bringBack);
    },
    afterUndo: (decision) => {
      if (isDecided({ ...decision.pr, sha: decision.body.sha })) return;
      const bringBack = begin(decision);
      const close = (): void => {
        clearTimeout(timer);
        waiting.delete(decision);
        if (offered === decision) offered = null;
      };
      const start = (): void => {
        close();
        if (!offered) say(decision.doing);
        void send(decision, bringBack);
      };
      const timer = setTimeout(start, UNDO_MS);
      waiting.set(decision, start);
      offered = decision;
      say(decision.doing, () => {
        close();
        bringBack();
        if (held.length > 0) report({ ok: false, message: held.splice(0).join(' ') });
      });
    },
  };
}
