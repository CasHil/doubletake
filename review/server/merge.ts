import type { Card } from '../shared/card.ts';
import { approvalOf, movedAfter } from './approval.ts';
import { approvalKey, approvalOn, read, returnedKey, sentBackKey, type App, type Reading } from './feed.ts';
import { refusal, type Answer, type Outcome, type Target } from './github.ts';
import type { Commit } from './proof.ts';
import { headOf, openPulls, readPull, type Pull } from './pull.ts';

const SETTLE_TRIES = 4;
const SETTLE_MS = 2000;
const FOLLOWED_PER_REQUEST = 2;
const ENDED = 'ended';

interface Budget {
  left: number;
}

interface Attempt {
  reading: Reading;
  budget: Budget;
  waited: boolean;
}

const stale = (message: string): Outcome => ({ ok: false, stale: true, message });

const outdated = (number: number): Outcome => stale(`#${number} got new commits since you saw it.`);

async function approve({ store, github }: App, target: Commit, { pr, change, promise, onto }: Reading): Promise<Outcome> {
  if ((await readPull(github, target))?.head.sha !== target.sha) return outdated(target.number);
  await store.put(approvalKey(target), approvalOf({ sha: target.sha, base: pr.base.ref, change, promise }));
  return { ok: true, message: `Approved #${target.number}. It merges ${onto ? 'after the PR below it' : 'once its checks are done'}.` };
}

async function liftOne({ github, store }: App, target: Target, merged: Pull): Promise<boolean> {
  const { ok } = await github.call(`/repos/${target.repo}/pulls/${target.number}`, { method: 'PATCH', body: { base: merged.base.ref } });
  const approval = ok ? await movedAfter(github, target.repo, { approval: await store.get(approvalKey(target)), merged }) : null;
  if (approval) await store.put(approvalKey(target), approval);
  return ok;
}

async function lift(app: App, repo: string, pr: Pull): Promise<{ above: number[]; moved: boolean }> {
  const above = await openPulls(app.github, repo, { base: pr.head.ref });
  const moves = await Promise.all(above.map((number) => liftOne(app, { repo, number }, pr)));
  return { above, moved: moves.every(Boolean) };
}

async function clearBranch(app: App, repo: string, pr: Pull): Promise<number[]> {
  if (pr.head.repo?.full_name !== repo || pr.head.ref === pr.base.repo.default_branch) return [];
  const { above, moved } = await lift(app, repo, pr);
  const others = (await openPulls(app.github, repo, { head: headOf(repo, pr.head.ref) })).filter((number) => number !== pr.number);
  const branch = pr.head.ref.split('/').map(encodeURIComponent).join('/');
  if (moved && others.length === 0 && app.settings.deleteMergedBranch) await app.github.call(`/repos/${repo}/git/refs/heads/${branch}`, { method: 'DELETE' });
  return above;
}

async function settled({ github, pause }: App, target: Target): Promise<string | undefined> {
  for (let tries = 0; tries < SETTLE_TRIES; tries += 1) {
    const state = (await readPull(github, target))?.mergeable_state;
    if (state !== 'unknown') return state;
    await pause(SETTLE_MS);
  }
  return 'unknown';
}

async function follow(app: App, target: Target, budget: Budget): Promise<Outcome | null> {
  if (budget.left === 0 || !(await app.store.get(approvalKey(target)))) return null;
  budget.left -= 1;
  await settled(app, target);
  const reading = await read(app, target);
  if (reading?.state !== 'ready' || reading.onto) return null;
  const approval = await approvalOn(app, target, reading);
  if (approval === 'none' || approval === 'lapsed' || (approval === 'carried' && reading.checks !== 'passed')) return null;
  return mergeRead(app, { ...target, sha: reading.pr.head.sha }, { reading, budget, waited: true });
}

async function followAll(app: App, repo: string, above: number[], budget: Budget): Promise<string> {
  let told = '';
  for (const number of above) {
    const outcome = await follow(app, { repo, number }, budget).catch(() => null);
    if (outcome?.ok) told += outcome.message.replace(/^Merged /, ', then ').replace(/\.$/, '');
  }
  return told;
}

const putMerge = ({ github, settings }: App, { repo, number, sha }: Commit) =>
  github.call(`/repos/${repo}/pulls/${number}/merge`, { method: 'PUT', body: { sha, merge_method: settings.mergeMethod } });

const approveOnGitHub = ({ github }: App, { repo, number, sha }: Commit) =>
  github.call(`/repos/${repo}/pulls/${number}/reviews`, { method: 'POST', body: { commit_id: sha, event: 'APPROVE' } });

function refused({ repo, number }: Target, answer: Answer, url: string): Outcome {
  const needs = answer.needs ? ` It needs at least ${answer.needs.replaceAll(',', ', ')}.` : '';
  const why = answer.status === 403 ? `The app's token isn't allowed to.${needs}` : refusal(repo, answer).message;
  return { ok: false, message: `GitHub didn't merge #${number}. ${why}`, refused: { why, url } };
}

async function endApproval({ store }: App, target: Commit, { waited }: Attempt): Promise<void> {
  if (waited) await Promise.all([store.delete(approvalKey(target)), store.put(returnedKey(target), crypto.randomUUID())]);
  else if (await store.get(approvalKey(target))) await store.put(approvalKey(target), ENDED);
}

async function mergeRefused(app: App, target: Commit, { answer, attempt, reviewed = false }: { answer: Answer; attempt: Attempt; reviewed?: boolean }): Promise<Outcome> {
  const forNow = answer.status >= 500 || answer.status === 429 || reviewed;
  if (!forNow) await endApproval(app, target, attempt);
  return refused(target, answer, attempt.reading.pr.html_url);
}

function notGreen({ number }: Target, url: string): Outcome {
  const why = "A check outside GitHub Actions didn't pass, or still runs. Your approval is on GitHub.";
  return { ok: false, message: `#${number} isn't merged. ${why}`, refused: { why, url } };
}

async function heldAfterReview(app: App, target: Commit, reading: Reading): Promise<Outcome | null> {
  const state = await settled(app, target);
  if (state === 'unknown') return approve(app, target, reading);
  return state === 'unstable' ? notGreen(target, reading.pr.html_url) : null;
}

async function forget({ store }: App, target: Commit, { returned }: Reading): Promise<void> {
  const keys = [approvalKey(target), sentBackKey(target), ...(returned === null ? [] : [returnedKey(target)])];
  await Promise.all(keys.map((key) => store.delete(key))).catch(() => null);
}

async function mergeRead(app: App, target: Commit, attempt: Attempt): Promise<Outcome> {
  const { reading, budget } = attempt;
  if (reading.state === 'blocked') return { ok: false, message: `#${target.number} can't merge. ${reading.why}.` };
  if (reading.onto || reading.state === 'waiting') return approve(app, target, reading);
  const review = reading.needsMe ? await approveOnGitHub(app, target) : null;
  if (review?.ok === false) return mergeRefused(app, target, { answer: review, attempt });
  const held = review && (await heldAfterReview(app, target, reading));
  if (held) return held;
  const merged = await putMerge(app, target);
  if (!merged.ok) return mergeRefused(app, target, { answer: merged, attempt, reviewed: review !== null });
  const above = await clearBranch(app, target.repo, reading.pr).catch((): number[] => []);
  await forget(app, target, reading);
  return { ok: true, message: `Merged #${target.number}${await followAll(app, target.repo, above, budget)}.` };
}

export async function merge(app: App, { base, seen, ...target }: Commit & { base: string; seen?: string }): Promise<Outcome> {
  const reading = await read(app, target);
  if (!reading) return stale(`#${target.number} isn't open here any more.`);
  if (reading.pr.head.sha !== target.sha) return outdated(target.number);
  if (reading.pr.base.ref !== base) return stale(`#${target.number} now merges into ${reading.pr.base.ref}, not ${base}.`);
  if (seen !== undefined && seen !== reading.seen) return stale(`The description or the proof of #${target.number} changed since you saw it.`);
  return mergeRead(app, target, { reading, budget: { left: FOLLOWED_PER_REQUEST }, waited: false });
}

const notFollowed = ({ number }: Card) => (error: unknown): Outcome => ({ ok: false, message: `#${number} isn't merged yet. ${error instanceof Error ? error.message : 'Something went wrong.'}` });

export async function mergeApproved(app: App, cards: Card[]): Promise<Outcome[]> {
  const outcomes: Outcome[] = [];
  for (const card of cards) {
    const outcome = card.approved ? await follow(app, card, { left: FOLLOWED_PER_REQUEST + 1 }).catch(notFollowed(card)) : null;
    if (outcome) outcomes.push(outcome);
  }
  return outcomes;
}
