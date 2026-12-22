import { results, type Results } from '../../format/results.ts';
import type { GitHub } from './github.ts';

export type Proof =
  | { kind: 'results'; results: Results }
  | { kind: 'pending' }
  | { kind: 'none' }
  | { kind: 'broken'; why: string };

export interface Commit {
  repo: string;
  number: number;
  sha: string;
}

const clipsFolder = (number: number, sha: string): string => `pr-${number}/${sha.slice(0, 7)}`;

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
