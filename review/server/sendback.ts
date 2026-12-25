import { approvalKey, sentBackKey, type App } from './feed.ts';
import { refusal, type Answer, type Outcome } from './github.ts';
import type { Commit } from './proof.ts';
import { readPull } from './pull.ts';
import { sendBackFor, shows, type SendBack } from '../settings.ts';

const quoted = (text: string): string => text.replace(/^/gm, '> ');

function deliver({ github }: App, { repo, number, sha }: Commit, { by, reason }: { by: SendBack; reason: string }): { to: string; sent: Promise<Answer> } {
  if (by.via === 'comment') {
    const body = { body: `**Sent back from review**\n\n${quoted(reason)}` };
    return { to: repo, sent: github.call(`/repos/${repo}/issues/${number}/comments`, { method: 'POST', body }) };
  }
  const body = { event_type: 'doubletake-send-back', client_payload: { repo, number, sha, reason } };
  return { to: by.repo, sent: github.call(`/repos/${by.repo}/dispatches`, { method: 'POST', body }) };
}

export async function sendBack(app: App, target: Commit, reason: string): Promise<Outcome> {
  const text = reason.trim();
  if (!text) return { ok: false, message: 'Say what needs to change.' };
  const pr = shows(app.settings, target.repo) ? await readPull(app.github, target) : null;
  if (pr?.state !== 'open') return { ok: false, stale: true, message: `#${target.number} isn't open here any more.` };
  await app.store.delete(approvalKey(target));
  const { to, sent } = deliver(app, target, { by: sendBackFor(app.settings, pr.base.repo), reason: text });
  const answer = await sent;
  if (!answer.ok) return refusal(to, answer);
  await app.store.put(sentBackKey(target), target.sha).catch(() => null);
  return { ok: true, message: `Sent #${target.number} back.` };
}
