import { z } from 'zod';
import { overall, type Results, type Take } from '../../format/results.ts';
import { shows, type Settings } from '../settings.ts';
import type { Card, CriterionCard, PageCard } from '../shared/card.ts';
import { changeOf, covers } from './approval.ts';
import { checksOf } from './checks.ts';
import { factsOf, readChanges } from './facts.ts';
import type { GitHub, Target } from './github.ts';
import { clipsFolder, readProof, type Commit, type Proof } from './proof.ts';
import { readPull, stackedOn, type Pull } from './pull.ts';
import { standing } from './state.ts';

const LONGEST_BODY = 10_000;
const CLIP_FILE = /^[\w-][\w.-]*$/;

export interface Store {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string) => Promise<void>;
  delete: (key: string) => Promise<void>;
}

export interface App {
  settings: Settings;
  github: GitHub;
  store: Store;
  pause: (ms: number) => Promise<void>;
}

export const approvalKey = ({ repo, number }: Target): string => `approved:${repo}#${number}`;
export const sentBackKey = ({ repo, number }: Target): string => `sent-back:${repo}#${number}`;

const found = z.object({ items: z.array(z.object({ number: z.number(), repository_url: z.string() })) });

function searchFor({ show }: Settings): string {
  const scope = 'owner' in show ? `user:${show.owner}` : show.repos.map((repo) => `repo:${repo}`).join(' ');
  return `/search/issues?per_page=100&q=${encodeURIComponent(`is:pr is:open draft:false archived:false ${scope}`)}`;
}

export async function openPrs({ github, settings }: App): Promise<Target[]> {
  const answer = await github.call(searchFor(settings));
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to the search for open PRs.`);
  const targets = found.parse(answer.data).items.map((item) => ({ repo: item.repository_url.split('/repos/')[1] ?? '', number: item.number }));
  return targets.filter(({ repo }) => shows(settings, repo));
}

export function summaryOf(body: string | null | undefined): string {
  const plain = (body ?? '').slice(0, LONGEST_BODY).replace(/<!--[\s\S]*?-->/g, '');
  const section = /^##+ +Summary\s*\n([\s\S]*?)(?=^##+ |$(?![\s\S]))/im.exec(plain)?.[1] ?? plain.split(/^##+ /m)[0] ?? '';
  const paragraph = section.trim().split(/\n\s*\n/)[0] ?? '';
  return paragraph.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '').replace(/\s+/g, ' ');
}

function noticeFor(summary: string, limit: number | null): string | null {
  const words = summary.split(/\s+/).filter(Boolean).length;
  return limit !== null && words > limit ? `The summary is ${words} words; the limit is ${limit}.` : null;
}

const httpsOnly = (link: string | null): string | null => (link && URL.canParse(link) && new URL(link).protocol === 'https:' ? link : null);

const clipAt = (file: string | null, { repo, number, sha }: Commit): string | null => (file && CLIP_FILE.test(file) ? `/clips/${repo}/${clipsFolder(number, sha)}/${file}` : null);

function namesOf({ phone, dark, kept, locale }: Results['criteria'][number]['options']): string[] {
  return [phone && 'phone', dark && 'dark', kept && 'kept', locale].filter((o) => typeof o === 'string');
}

const pageCard = ({ path, options, look, reason, before, after }: Results['pages'][number], commit: Commit): PageCard =>
  ({ path, options: namesOf(options), phone: options.phone === true, look, reason, before: clipAt(before, commit), after: clipAt(after, commit) });

function criterionCard(c: Results['criteria'][number], commit: Commit): CriterionCard {
  const take = (played: Take | null): CriterionCard['before'] =>
    played && { held: played.held, clip: clipAt(played.clip, commit) };
  return { n: c.n, title: c.title, options: namesOf(c.options), phone: c.options.phone === true, verdict: c.verdict, reason: c.reason, before: take(c.before), after: take(c.after) };
}

function proofCard(proof: Proof, commit: Commit): Card['proof'] {
  if (proof.kind !== 'results') return { kind: proof.kind, verdict: null, note: proof.kind === 'broken' ? proof.why : null, problems: [], criteria: [], pages: [] };
  const { problems, none, criteria, pages } = proof.results;
  return { kind: 'results', verdict: overall(proof.results), note: none, problems, criteria: criteria.map((c) => criterionCard(c, commit)), pages: pages.map((p) => pageCard(p, commit)) };
}

export type Reading = Pick<Card, 'state' | 'why' | 'onto' | 'facts'> & { pr: Pull; proof: Proof; change: string | null };

export async function read({ github, settings }: App, target: Target): Promise<Reading | null> {
  if (!shows(settings, target.repo)) return null;
  const pr = await readPull(github, target);
  if (pr?.state !== 'open') return null;
  const [proof, checks, onto, changes] = await Promise.all([
    readProof(github, { ...target, sha: pr.head.sha }, settings.clipsBranch),
    checksOf(github, target.repo, pr.head.sha),
    stackedOn(github, pr),
    readChanges(github, pr),
  ]);
  const change = await changeOf(changes, pr.changed_files);
  return { pr, proof, onto, change, facts: factsOf({ pr, proof, checks, changes }), ...standing({ mergeState: pr.mergeable_state, checks, proof, mergeWithoutProof: settings.mergeWithoutProof }) };
}

export async function cardFor(app: App, target: Target): Promise<Card | null> {
  const [reading, approved, sentBack] = await Promise.all([read(app, target), app.store.get(approvalKey(target)), app.store.get(sentBackKey(target))]);
  if (!reading) return null;
  const { pr, proof, onto, state, why, facts, change } = reading;
  const { sha, ref: head } = pr.head;
  const summary = summaryOf(pr.body);
  return {
    ...target,
    title: pr.title,
    sha,
    url: pr.html_url,
    preview: proof.kind === 'results' ? httpsOnly(proof.results.preview) : null,
    head,
    base: pr.base.ref,
    onto,
    into: !onto && pr.base.ref !== pr.base.repo.default_branch ? pr.base.ref : null,
    summary,
    notice: noticeFor(summary, app.settings.summaryWordLimit),
    state,
    why,
    size: { added: pr.additions, removed: pr.deletions, files: pr.changed_files },
    facts,
    proof: proofCard(proof, { ...target, sha }),
    approved: covers(approved, { sha, change }),
    sentBack: sentBack === sha,
  };
}
