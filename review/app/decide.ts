import { z } from 'zod/mini';
import { keyOf, type Fetch, type PrRef } from './cards.ts';

export const UNDO_MS = 4000;
export const DOUBLE_TAP_MS = 1000;

const refusal = z.object({ why: z.string(), url: z.string() });
const outcome = z.object({ ok: z.boolean(), message: z.string(), stale: z.optional(z.boolean()), refused: z.optional(refusal) });
export type Refusal = z.infer<typeof refusal>;
export type Outcome = z.infer<typeof outcome>;

type Body = { action: 'merge'; sha: string; base: string; seen: string } | { action: 'sendback'; sha: string; reason: string } | { action: 'pick'; sha: string; letter: string | null; remark: string };
type BringBack = (refused?: Refusal) => void;

type Version = PrRef & { sha: string; seen: string };

export interface Decision {
  pr: Version;
  body: Body;
  doing: string;
  setAside: () => BringBack;
  swiped?: boolean;
}

export interface Screen {
  say: (text: string) => void;
  offerUndo: (text: string, undo: () => void) => () => void;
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
  isDecided: (pr: Version) => boolean;
}

const versionOf = ({ sha, seen }: Version): string => `${sha} ${seen}`;

export function decider(fetcher: Fetch, { say, offerUndo, report, reload }: Screen): Decider {
  const decided = new Map<string, string>();
  let settling: ReturnType<typeof setTimeout> | null = null;
  const isDecided = (pr: Version): boolean => decided.get(keyOf(pr)) === versionOf(pr);
  const send = async ({ pr, body }: Decision, bringBack: BringBack): Promise<void> => {
    const result = await postJson(fetcher, `/api/prs/${pr.number}`, { ...body, repo: pr.repo });
    report(result);
    if (!result.ok) bringBack(result.refused);
    if (result.stale || (result.ok && body.action === 'merge')) reload();
  };
  const begin = ({ pr, setAside }: Decision): BringBack => {
    decided.set(keyOf(pr), versionOf(pr));
    if (settling) clearTimeout(settling);
    settling = setTimeout(() => { settling = null; }, DOUBLE_TAP_MS);
    const putBack = setAside();
    return (refused) => {
      decided.delete(keyOf(pr));
      putBack(refused);
    };
  };
  return {
    isDecided,
    now: async (decision) => {
      if (isDecided(decision.pr)) return;
      const bringBack = begin(decision);
      say(decision.doing);
      await send(decision, bringBack);
    },
    afterUndo: (decision) => {
      if ((settling && !decision.swiped) || isDecided(decision.pr)) return;
      const bringBack = begin(decision);
      const timer = setTimeout(() => {
        closeUndo();
        say(decision.doing);
        void send(decision, bringBack);
      }, UNDO_MS);
      const closeUndo = offerUndo(decision.doing, () => {
        clearTimeout(timer);
        bringBack();
      });
    },
  };
}
