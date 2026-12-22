import type { Card } from '../shared/card.ts';
import { approvalKey, read, sentBackKey, type App, type Reading } from './feed.ts';
import { refusal as writeRefused, type Outcome, type Target } from './github.ts';
import type { Commit } from './proof.ts';
import { openPulls, readPull, type Pull } from './pull.ts';

const SETTLE_TRIES = 4;
const SETTLE_MS = 2000;
const FOLLOWED_PER_REQUEST = 2;

interface Budget {
  left: number;
}

const stale = (message: string): Outcome => ({ ok: false, stale: true, message });

async function approve({ store }: App, target: Commit): Promise<Outcome> {
  await store.put(approvalKey(target), target.sha);
  return { ok: true, message: `Approved #${target.number}. It merges after the PR below it.` };
}

async function lift({ github }: App, repo: string, pr: Pull): Promise<{ above: number[]; moved: boolean }> {
  const above = await openPulls(github, repo, { base: pr.head.ref });
  const moves = await Promise.all(above.map((number) => github.call(`/repos/${repo}/pulls/${number}`, { method: 'PATCH', body: { base: pr.base.ref } })));
  return { above, moved: moves.every(({ ok }) => ok) };
}

async function clearBranch(app: App, repo: string, pr: Pull): Promise<number[]> {
  if (pr.head.repo?.full_name !== repo || pr.head.ref === pr.base.repo.default_branch) return [];
  const { above, moved } = await lift(app, repo, pr);
  const branch = pr.head.ref.split('/').map(encodeURIComponent).join('/');
  if (moved && app.settings.deleteMergedBranch) await app.github.call(`/repos/${repo}/git/refs/heads/${branch}`, { method: 'DELETE' });
  return above;
}

async function settled({ github, pause }: App, target: Target): Promise<void> {
  for (let tries = 0; tries < SETTLE_TRIES; tries += 1) {
    if ((await readPull(github, target))?.mergeable_state !== 'unknown') return;
    await pause(SETTLE_MS);
  }
}

async function follow(app: App, target: Target, budget: Budget): Promise<Outcome | null> {
  const sha = await app.store.get(approvalKey(target));
  if (!sha || budget.left === 0) return null;
  budget.left -= 1;
  await settled(app, target);
  return mergeWithin(app, { ...target, sha }, budget);
}

async function followAll(app: App, repo: string, above: number[], budget: Budget): Promise<string> {
  let told = '';
  for (const number of above) {
    const outcome = await follow(app, { repo, number }, budget).catch(() => null);
    if (outcome?.ok) told += outcome.message.replace(/^Merged /, ', then ').replace(/\.$/, '');
  }
  return told;
}

function refused(reading: Reading, { number, sha }: Commit): Outcome | null {
  if (reading.pr.head.sha !== sha) return stale(`#${number} got new commits since you saw it.`);
  return reading.state === 'ready' ? null : { ok: false, message: `#${number} can't merge. ${reading.why}.` };
}

const putMerge = ({ github, settings }: App, { repo, number, sha }: Commit) =>
  github.call(`/repos/${repo}/pulls/${number}/merge`, { method: 'PUT', body: { sha, merge_method: settings.mergeMethod } });

async function mergeWithin(app: App, target: Commit, budget: Budget): Promise<Outcome> {
  const reading = await read(app, target);
  if (!reading) return stale(`#${target.number} isn't open here any more.`);
  const refusal = refused(reading, target);
  if (refusal) return refusal;
  if (reading.onto) return approve(app, target);
  const merged = await putMerge(app, target);
  if (!merged.ok) return writeRefused(target.repo, merged);
  const above = await clearBranch(app, target.repo, reading.pr);
  await Promise.all([approvalKey(target), sentBackKey(target)].map((key) => app.store.delete(key))).catch(() => null);
  return { ok: true, message: `Merged #${target.number}${await followAll(app, target.repo, above, budget)}.` };
}

export const merge = (app: App, target: Commit): Promise<Outcome> => mergeWithin(app, target, { left: FOLLOWED_PER_REQUEST });

export async function mergeApproved(app: App, cards: Card[]): Promise<Outcome[]> {
  const outcomes: Outcome[] = [];
  for (const card of cards) {
    if (card.approved && !card.onto && card.state === 'ready') outcomes.push(await merge(app, card));
  }
  return outcomes;
}
