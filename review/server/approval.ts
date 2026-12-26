import { z } from 'zod';
import { comparison, type ChangedFile, type Changes } from './facts.ts';
import type { GitHub, Target } from './github.ts';

const HUNK_POSITION = /^@@ .*$/gm;
const PER_PAGE = 100;

const stored = z.object({ sha: z.string(), base: z.string(), change: z.string().nullable(), promise: z.string() });
const commits = z.array(z.object({ sha: z.string(), parents: z.array(z.unknown()) }));

type Version = z.infer<typeof stored>;

function contentOf({ filename, status, previous_filename: before, patch, sha }: ChangedFile): string | null {
  const content = patch?.replace(HUNK_POSITION, '@@') ?? sha;
  return content === undefined ? null : JSON.stringify([filename, status, before ?? null, content]);
}

export async function digestOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const promiseOf = ({ title, body }: { title: string; body?: string | null | undefined }): Promise<string> => digestOf(JSON.stringify([title, body ?? '']));

export async function changeOf({ files }: Changes, total: number): Promise<string | null> {
  const contents = (files ?? []).map(contentOf);
  if (contents.length === 0 || contents.length < total || contents.includes(null)) return null;
  return digestOf(contents.join('\n'));
}

export const approvalOf = ({ sha, base, change, promise }: Version): string => JSON.stringify({ sha, base, change, promise });

function readApproval(approval: string | null): Version | null {
  if (!approval?.startsWith('{')) return null;
  return stored.safeParse(JSON.parse(approval)).data ?? null;
}

interface Merged {
  head: { ref: string; sha: string };
  base: { ref: string };
}

export async function movedAfter(github: GitHub, repo: string, { approval, merged }: { approval: string | null; merged: Merged }): Promise<string | null> {
  const version = readApproval(approval);
  if (version?.base !== merged.head.ref) return null;
  const compared = comparison.safeParse((await github.call(`/repos/${repo}/compare/${merged.head.sha}...${version.sha}?per_page=1`)).data).data;
  return compared?.behind_by === 0 ? approvalOf({ ...version, base: merged.base.ref }) : null;
}

async function onlyMergesSince(github: GitHub, { repo, number }: Target, sha: string): Promise<boolean> {
  const listed = commits.safeParse((await github.call(`/repos/${repo}/pulls/${number}/commits?per_page=${PER_PAGE}`)).data).data ?? [];
  const at = listed.findIndex((commit) => commit.sha === sha);
  return at !== -1 && listed.length < PER_PAGE && listed.slice(at + 1).every(({ parents }) => parents.length > 1);
}

export type Standing = 'none' | 'lapsed' | 'exact' | 'carried';

export async function approvalStands(github: GitHub, target: Target, { approval, now }: { approval: string | null; now: Version }): Promise<Standing> {
  const approved = readApproval(approval);
  if (approved?.promise !== now.promise) return approval === null ? 'none' : 'lapsed';
  const sameChange = approved.change !== null && approved.change === now.change;
  if (approved.sha === now.sha) return approved.base === now.base || sameChange ? 'exact' : 'lapsed';
  return sameChange && (await onlyMergesSince(github, target, approved.sha)) ? 'carried' : 'lapsed';
}
