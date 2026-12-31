import { z } from 'zod';
import { CLIPS_REFS, clipsFolder, clipsRef } from '../../format/clips.ts';
import { results, type Results } from '../../format/results.ts';
import { VERSIONS_FILE, versions, type Versions } from '../../format/versions.ts';
import type { TextFile } from '../shared/card.ts';
import { finished, type Checks } from './checks.ts';
import type { GitHub, Target } from './github.ts';

export type Proof =
  | { kind: 'results'; results: Results }
  | { kind: 'versions'; versions: Versions }
  | { kind: 'pending' }
  | { kind: 'none' }
  | { kind: 'text'; files: TextFile[] }
  | { kind: 'checks'; names: string[] }
  | { kind: 'broken'; why: string };

export interface Commit extends Target {
  sha: string;
}

const broken = (why: string): Proof => ({ kind: 'broken', why });

const UNKNOWN = broken("The proof is damaged, or from a version of Doubletake this app doesn't know.");

const ofCommit = <T extends { sha: string }>(read: T | undefined, sha: string, proven: (read: T) => Proof): Proof => {
  if (!read) return UNKNOWN;
  return read.sha === sha ? proven(read) : broken('The proof belongs to another commit.');
};

async function parsed(response: Response, sha: string): Promise<Proof> {
  return ofCommit(results.safeParse(await response.json().catch(() => null)).data, sha, (read) => ({ kind: 'results', results: read }));
}

async function readVersions(github: GitHub, { repo, number, sha }: Commit): Promise<Proof> {
  const response = await github.file(repo, `${clipsFolder(number, sha)}/${VERSIONS_FILE}`, clipsRef(number));
  if (!response.ok) return broken(`The versions can't be read: GitHub answered ${response.status}.`);
  return ofCommit(versions.safeParse(await response.json().catch(() => null)).data, sha, (read) => ({ kind: 'versions', versions: read }));
}

async function missing(github: GitHub, repo: string): Promise<Proof> {
  const { ok, status, data } = await github.call(`/repos/${repo}/git/matching-refs/${CLIPS_REFS.replace('refs/', '')}`);
  if (!ok) return broken(`The proof can't be read: GitHub answered ${status}.`);
  return { kind: Array.isArray(data) && data.length > 0 ? 'pending' : 'none' };
}

export async function readProof(github: GitHub, { repo, number, sha }: Commit): Promise<Proof> {
  const response = await github.file(repo, `${clipsFolder(number, sha)}/results.json`, clipsRef(number));
  if (response.ok) return parsed(response, sha);
  if (response.status === 404) return missing(github, repo);
  return broken(`The proof can't be read: GitHub answered ${response.status}.`);
}

const listing = z.array(z.object({ name: z.string(), sha: z.string() }));

export interface Recording {
  proof: Proof;
  files: z.infer<typeof listing>;
}

export async function readRecording(github: GitHub, commit: Commit): Promise<Recording> {
  const { repo, number, sha } = commit;
  const { ok, status, data } = await github.call(`/repos/${repo}/contents/${clipsFolder(number, sha)}?ref=${encodeURIComponent(clipsRef(number))}`);
  if (status === 404) return { files: [], proof: await missing(github, repo) };
  if (!ok) return { files: [], proof: broken(`The proof can't be read: GitHub answered ${status}.`) };
  const files = listing.parse(data);
  const asks = files.some(({ name }) => name === VERSIONS_FILE);
  return { files, proof: await (asks ? readVersions : readProof)(github, commit) };
}

export async function orElse(proof: Proof, { checks, files, passed }: { checks: Checks; files: TextFile[] | null; passed: () => Promise<string[]> }): Promise<Proof> {
  const nothing = proof.kind === 'none' || (proof.kind === 'pending' && finished(checks));
  if (!nothing) return proof;
  if (files) return { kind: 'text', files };
  const names = checks === 'passed' ? await passed() : [];
  return names.length > 0 ? { kind: 'checks', names } : proof;
}
