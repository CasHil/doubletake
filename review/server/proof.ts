import { z } from 'zod';
import { APP_NAME } from '../../format/criteria.ts';
import { results, type Results } from '../../format/results.ts';
import type { TextFile } from '../shared/card.ts';
import { finished, type Checks } from './checks.ts';
import type { GitHub, Target } from './github.ts';
import { together } from './per-app.ts';

export type Proof =
  | { kind: 'results'; results: Results }
  | { kind: 'pending' }
  | { kind: 'none' }
  | { kind: 'text'; files: TextFile[] }
  | { kind: 'checks'; names: string[] }
  | { kind: 'broken'; why: string };

export interface Commit extends Target {
  sha: string;
}

export const clipsFolder = (number: number, sha: string): string => `pr-${number}/${sha.slice(0, 7)}`;

const broken = (why: string): Proof => ({ kind: 'broken', why });

async function parsed(response: Response, sha: string): Promise<Proof> {
  const read = results.safeParse(await response.json().catch(() => null));
  if (!read.success) return broken("The proof is damaged, or from a version of Doubletake this app doesn't know.");
  return read.data.sha === sha ? { kind: 'results', results: read.data } : broken('The proof belongs to another commit.');
}

async function missing(github: GitHub, repo: string, branch: string): Promise<Proof> {
  const { ok, status } = await github.call(`/repos/${repo}/branches/${encodeURIComponent(branch)}`);
  if (ok) return { kind: 'pending' };
  return status === 404 ? { kind: 'none' } : unreadable(status);
}

const unreadable = (status: number): Proof => broken(`The proof can't be read: GitHub answered ${status}.`);
const listing = z.array(z.object({ name: z.string(), type: z.string() }));

async function readPerApp(github: GitHub, { repo, number, sha }: Commit, branch: string): Promise<Proof> {
  const folder = clipsFolder(number, sha);
  const { ok, status, data } = await github.call(`/repos/${repo}/contents/${folder}?ref=${encodeURIComponent(branch)}`);
  if (!ok) return status === 404 ? missing(github, repo, branch) : unreadable(status);
  const apps = listing.parse(data).filter(({ name, type }) => type === 'dir' && APP_NAME.test(name));
  const proofs = await Promise.all(apps.map(async ({ name }) => {
    const response = await github.file(repo, `${folder}/${name}/results.json`, branch);
    return response.ok ? parsed(response, sha) : unreadable(response.status);
  }));
  const joined = together(proofs.flatMap((proof) => (proof.kind === 'results' ? [proof.results] : [])));
  return proofs.find(({ kind }) => kind !== 'results') ?? (joined ? { kind: 'results', results: joined } : { kind: 'pending' });
}

export async function readProof(github: GitHub, commit: Commit, branch: string): Promise<Proof> {
  const response = await github.file(commit.repo, `${clipsFolder(commit.number, commit.sha)}/results.json`, branch);
  if (response.ok) return parsed(response, commit.sha);
  return response.status === 404 ? readPerApp(github, commit, branch) : unreadable(response.status);
}

export async function recordedFiles(github: GitHub, { repo, number, sha }: Commit, branch: string): Promise<{ name: string; sha: string }[]> {
  const { ok, status, data } = await github.call(`/repos/${repo}/contents/${clipsFolder(number, sha)}?ref=${encodeURIComponent(branch)}`);
  if (!ok && status !== 404) throw new Error(`GitHub answered ${status} to the clips of #${number}.`);
  return z.array(z.object({ name: z.string(), sha: z.string() })).parse(ok ? data : []);
}

export async function orElse(proof: Proof, { checks, files, passed }: { checks: Checks; files: TextFile[] | null; passed: () => Promise<string[]> }): Promise<Proof> {
  const nothing = proof.kind === 'none' || (proof.kind === 'pending' && finished(checks));
  if (!nothing) return proof;
  if (files) return { kind: 'text', files };
  const names = checks === 'passed' ? await passed() : [];
  return names.length > 0 ? { kind: 'checks', names } : proof;
}
