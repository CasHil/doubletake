import { z } from 'zod';
import { results, type Results } from '../../format/results.ts';
import type { TextFile } from '../shared/card.ts';
import { finished, type Checks } from './checks.ts';
import type { GitHub, Target } from './github.ts';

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
  return status === 404 ? { kind: 'none' } : broken(`The proof can't be read: GitHub answered ${status}.`);
}

export async function readProof(github: GitHub, { repo, number, sha }: Commit, branch: string): Promise<Proof> {
  const response = await github.file(repo, `${clipsFolder(number, sha)}/results.json`, branch);
  if (response.ok) return parsed(response, sha);
  if (response.status === 404) return missing(github, repo, branch);
  return broken(`The proof can't be read: GitHub answered ${response.status}.`);
}

const listing = z.array(z.object({ name: z.string(), sha: z.string() }));

export interface Recording {
  proof: Proof;
  files: z.infer<typeof listing>;
}

export async function readRecording(github: GitHub, commit: Commit, branch: string): Promise<Recording> {
  const { repo, number, sha } = commit;
  const { ok, status, data } = await github.call(`/repos/${repo}/contents/${clipsFolder(number, sha)}?ref=${encodeURIComponent(branch)}`);
  if (status === 404) return { files: [], proof: await missing(github, repo, branch) };
  if (!ok) return { files: [], proof: broken(`The proof can't be read: GitHub answered ${status}.`) };
  return { files: listing.parse(data), proof: await readProof(github, commit, branch) };
}

export async function orElse(proof: Proof, { checks, files, passed }: { checks: Checks; files: TextFile[] | null; passed: () => Promise<string[]> }): Promise<Proof> {
  const nothing = proof.kind === 'none' || (proof.kind === 'pending' && finished(checks));
  if (!nothing) return proof;
  if (files) return { kind: 'text', files };
  const names = checks === 'passed' ? await passed() : [];
  return names.length > 0 ? { kind: 'checks', names } : proof;
}
