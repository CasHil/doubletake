import { z } from 'zod';
import { clipsFolder } from '../../format/clips.ts';
import { withoutComments } from '../../format/comments.ts';
import { overall, type Comparison as Ending, type Results, type Take } from '../../format/results.ts';
import type { Versions } from '../../format/versions.ts';
import { watchedIn } from '../../format/watched.ts';
import { proofChecksOf, sendBackFor, shows, type Settings } from '../settings.ts';
import type { Card, Comparison, CriterionCard, PageCard, VersionsCard } from '../shared/card.ts';
import { approvalStands, changeOf, digestOf, promiseOf, type Standing } from './approval.ts';
import { checksOf, finished, passedJobs, ran, type Checks } from './checks.ts';
import { factsOf, readChanges } from './facts.ts';
import type { GitHub, Target } from './github.ts';
import { withOutside } from './outside-checks.ts';
import { placeOf } from './place.ts';
import { readRecording, orElse, type Commit, type Proof } from './proof.ts';
import { readPull, stackedOn, waitsForMyReview, type Pull } from './pull.ts';
import { standing } from './state.ts';
import { changedText, withHiddenShown } from './words.ts';

const LONGEST_BODY = 10_000;
const PER_PAGE = 100;
const MOST_PAGES = 10;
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
export const returnedKey = ({ repo, number }: Target): string => `returned:${repo}#${number}`;
export const sentBackKey = ({ repo, number }: Target): string => `sent-back:${repo}#${number}`;

const found = z.object({ items: z.array(z.object({ number: z.number(), repository_url: z.string() })) });

function searchFor({ show }: Settings): string {
  const scope = 'owner' in show ? `user:${show.owner}` : show.repos.map((repo) => `repo:${repo}`).join(' ');
  return `/search/issues?per_page=${PER_PAGE}&q=${encodeURIComponent(`is:pr is:open draft:false archived:false ${scope}`)}`;
}

export async function openPrs(app: App): Promise<Target[]> {
  const items: z.infer<typeof found>['items'] = [];
  for (let page = 1; page <= MOST_PAGES; page += 1) {
    const answer = await app.github.call(`${searchFor(app.settings)}&page=${page}`);
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to the search for open PRs.`);
    const onPage = found.parse(answer.data).items;
    items.push(...onPage);
    if (onPage.length < PER_PAGE) break;
  }
  const targets = items.map((item) => ({ repo: item.repository_url.split('/repos/')[1] ?? '', number: item.number }));
  return targets.filter(({ repo }) => shows(app.settings, repo));
}

export function summaryOf(body: string | null | undefined): string {
  const plain = withoutComments((body ?? '').slice(0, LONGEST_BODY));
  const section = /^##+ +Summary\s*\n([\s\S]*?)(?=^##+ |$(?![\s\S]))/im.exec(plain)?.[1] ?? plain.split(/^##+ /m)[0] ?? '';
  const paragraph = section.trim().split(/\n\s*\n/)[0] ?? '';
  return paragraph.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '').replace(/\s+/g, ' ');
}

function noticeFor(summary: string, limit: number | null): string | null {
  const words = summary.split(/\s+/).filter(Boolean).length;
  return limit !== null && words > limit ? `The summary is ${words} words; the limit is ${limit}.` : null;
}

const httpsOnly = (link: string | null): string | null => (link && URL.canParse(link) && new URL(link).protocol === 'https:' ? link : null);

type Shown = Commit & { seen: string };

const clipAt = (file: string | null, { repo, number, sha, seen }: Shown): string | null => (file && CLIP_FILE.test(file) ? `/clips/${repo}/${clipsFolder(number, sha)}/${file}?${seen.slice(0, 16)}` : null);

function namesOf({ phone, dark, kept, locale }: Results['criteria'][number]['options']): string[] {
  return [phone && 'phone', dark && 'dark', kept && 'kept', locale].filter((o) => typeof o === 'string');
}

const compared = ({ look, reason, before, after, spots, moreSpots }: Ending, commit: Shown): Comparison => ({
  look,
  reason,
  before: clipAt(before, commit),
  after: clipAt(after, commit),
  spots: spots.map((spot) => ({ before: clipAt(spot.before, commit), after: clipAt(spot.after, commit), clip: clipAt(spot.clip ?? null, commit) })),
  moreSpots,
});

const pageCard = ({ path, options, words, ...page }: Results['pages'][number], commit: Shown): Omit<PageCard, 'watchedIn'> => ({
  ...compared(page, commit),
  path,
  options: namesOf(options),
  phone: options.phone === true,
  words: words.map(({ kind, text }) => ({ kind, text: withHiddenShown(text) })),
});

function criterionCard(c: Results['criteria'][number], commit: Shown): CriterionCard {
  const take = (played: Take | null): CriterionCard['before'] =>
    played && { held: played.held, clip: clipAt(played.clip, commit) };
  return { n: c.n, title: c.title, options: namesOf(c.options), phone: c.options.phone === true, verdict: c.verdict, reason: c.reason, before: take(c.before), after: take(c.after), both: clipAt(c.both?.stacked ?? null, commit), end: c.end && compared(c.end, commit) };
}

function noteOf(proof: Proof): string | null {
  if (proof.kind === 'checks') return proof.names.join(', ');
  return proof.kind === 'broken' ? proof.why : null;
}

function versionsCard({ clip, now, versions }: Versions, commit: Shown): VersionsCard | null {
  const src = clipAt(clip?.file ?? null, commit);
  if (!clip || !src) return null;
  const all = [{ letter: null, title: 'Now', ...now }, ...versions];
  return { clip: src, width: clip.width, height: clip.height, all: all.map(({ letter, title, held, error, place }) => ({ letter, title, held, error, place })) };
}

function proofCard(proof: Proof, commit: Shown): Card['proof'] {
  const text = proof.kind === 'text' ? proof.files : [];
  const versions = proof.kind === 'versions' ? versionsCard(proof.versions, commit) : null;
  if (proof.kind !== 'results') return { text, versions, kind: proof.kind, verdict: null, note: noteOf(proof), problems: [], criteria: [], pages: [] };
  const { problems, none, criteria, pages } = proof.results;
  const watched = watchedIn(proof.results);
  return { text, versions, kind: 'results', verdict: overall(proof.results), note: none, problems, criteria: criteria.map((c) => criterionCard(c, commit)), pages: pages.map((p) => ({ ...pageCard(p, commit), watchedIn: watched.get(p) ?? null })) };
}

export type Reading = Pick<Card, 'state' | 'why' | 'onto' | 'facts'> & { pr: Pull; proof: Proof; change: string | null; checks: Checks; needsMe: boolean; seen: string; promise: string; returned: string | null };

export async function read({ github, settings, store }: App, target: Target): Promise<Reading | null> {
  if (!shows(settings, target.repo)) return null;
  const pr = await readPull(github, target);
  if (pr?.state !== 'open') return null;
  const [recording, inActions, onto, changes, needsMe, returned] = await Promise.all([
    readRecording(github, { ...target, sha: pr.head.sha }),
    checksOf(github, target.repo, pr.head.sha),
    stackedOn(github, pr),
    readChanges(github, pr),
    waitsForMyReview(github, pr),
    store.get(returnedKey(target)),
  ]);
  const checks = needsMe && (finished(inActions) || inActions === 'none') ? await withOutside(inActions, github, { repo: target.repo, sha: pr.head.sha }) : inActions;
  const passed = (): Promise<string[]> => passedJobs(github, { repo: target.repo, sha: pr.head.sha, names: proofChecksOf(settings, target.repo) });
  const proof = await orElse(recording.proof, { checks, files: changedText(changes, pr.changed_files), passed });
  const change = await changeOf(changes, pr.changed_files);
  const promise = await promiseOf(pr);
  const recorded = proof.kind === 'results' || proof.kind === 'versions' ? recording.files : null;
  const seen = await digestOf(JSON.stringify([promise, pr.base.ref, returned, recorded]));
  const evidence = { mergeState: pr.mergeable_state, waitsForMyReview: needsMe, checks, proof, mergeWithoutProof: settings.mergeWithoutProof };
  return { pr, proof, onto, change, checks, needsMe, seen, promise, returned, facts: factsOf({ pr, proof, checks, changes }), ...standing(evidence) };
}

export async function approvalOn({ github, store }: App, target: Target, { pr, change, promise }: Reading): Promise<Standing> {
  return approvalStands(github, target, { approval: await store.get(approvalKey(target)), now: { sha: pr.head.sha, base: pr.base.ref, change, promise } });
}

export async function cardFor(app: App, target: Target): Promise<Card | null> {
  const [reading, sentBack] = await Promise.all([read(app, target), app.store.get(sentBackKey(target))]);
  if (!reading) return null;
  const approval = await approvalOn(app, target, reading);
  const { pr, proof, onto, state, why, facts, checks, seen, returned } = reading;
  const { sha, ref: head } = pr.head;
  const summary = summaryOf(pr.body);
  const decided = {
    ...target,
    onto,
    state,
    proof: proofCard(proof, { ...target, sha, seen }),
    approved: approval === 'exact' || (approval === 'carried' && ran(checks)),
    sentBack: sentBack === sha,
  };
  return {
    ...decided,
    place: placeOf(decided, app.settings, { fromFork: pr.head.repo?.full_name !== pr.base.repo.full_name, mergeState: pr.mergeable_state }),
    title: pr.title,
    sha,
    seen,
    cameBack: approval === 'lapsed' || returned !== null,
    url: pr.html_url,
    preview: proof.kind === 'results' ? httpsOnly(proof.results.preview) : null,
    head,
    base: pr.base.ref,
    into: !onto && pr.base.ref !== pr.base.repo.default_branch ? pr.base.ref : null,
    summary,
    notice: noticeFor(summary, app.settings.summaryWordLimit),
    why,
    size: { added: pr.additions, removed: pr.deletions, files: pr.changed_files },
    facts,
    sendBack: sendBackFor(app.settings, pr).via,
  };
}
