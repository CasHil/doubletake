import { approvalKey, sentBackKey, type App } from './feed.ts';
import { refusal, type Answer, type Outcome } from './github.ts';
import type { Commit } from './proof.ts';
import { readPull, type Pull } from './pull.ts';
import { sendBackFor, shows, type SendBack } from '../settings.ts';

const quoted = (text: string): string => text.replace(/^/gm, '> ');

interface Told {
  title: string;
  reason: string;
  done: string;
  describe?: (body: string) => string | null;
}

const MOST_IN_A_DISPATCH = 40_000;

const checksumOf = async (text: string): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function newDescription({ describe }: Told, { body }: Pull): Promise<object> {
  const now = body ?? '';
  const description = describe?.(now) ?? null;
  return description !== null && description.length <= MOST_IN_A_DISPATCH ? { description, replaces: await checksumOf(now) } : {};
}

function deliver({ github }: App, { repo, number, sha }: Commit, { by, told: { title, reason }, description }: { by: SendBack; told: Told; description: object }): { to: string; sent: Promise<Answer> } {
  if (by.via === 'comment') {
    const body = { body: `**${title}**\n\n${quoted(reason)}` };
    return { to: repo, sent: github.call(`/repos/${repo}/issues/${number}/comments`, { method: 'POST', body }) };
  }
  const body = { event_type: 'doubletake-send-back', client_payload: { repo, number, sha, reason, ...description } };
  return { to: by.repo, sent: github.call(`/repos/${by.repo}/dispatches`, { method: 'POST', body }) };
}

export async function tell(app: App, target: Commit, told: Told): Promise<Outcome> {
  const pr = shows(app.settings, target.repo) ? await readPull(app.github, target) : null;
  if (pr?.state !== 'open') return { ok: false, stale: true, message: `#${target.number} isn't open here any more.` };
  const by = sendBackFor(app.settings, pr);
  if (by.via === 'dispatch' && pr.head.sha !== target.sha) return { ok: false, stale: true, message: `#${target.number} got new commits since you saw it, so it wasn't sent.` };
  await app.store.delete(approvalKey(target));
  const { to, sent } = deliver(app, target, { by, told, description: await newDescription(told, pr) });
  const answer = await sent;
  if (!answer.ok) return refusal(to, answer);
  await app.store.put(sentBackKey(target), target.sha).catch(() => null);
  return { ok: true, message: told.done };
}

export async function sendBack(app: App, target: Commit, reason: string): Promise<Outcome> {
  const text = reason.trim();
  if (!text) return { ok: false, message: 'Say what needs to change.' };
  return tell(app, target, { title: 'Sent back from review', reason: text, done: `Sent #${target.number} back.` });
}
