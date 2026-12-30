import { contradicted, overall, type Results } from '../../format/results.ts';
import type { State } from '../shared/card.ts';
import { finished, type Checks } from './checks.ts';
import type { Proof } from './proof.ts';

export interface Standing {
  state: State;
  why: string;
}

const blocked = (why: string): Standing => ({ state: 'blocked', why });
const waiting = (why: string): Standing => ({ state: 'waiting', why });

const NO_PROOF = 'No proof on this PR';
const READY: Standing = { state: 'ready', why: 'Ready to merge' };

const BY_MERGE_STATE: Record<string, Standing> = {
  clean: READY,
  dirty: blocked('It conflicts with its base branch'),
  behind: blocked('It is behind its base branch'),
  unstable: blocked("A check didn't pass"),
  draft: blocked('It is still a draft'),
  blocked: waiting('GitHub still needs a check or a review'),
};

function byResults(recorded: Results): Standing {
  const verdict = overall(recorded);
  if (verdict === 'pass') return READY;
  if (contradicted(recorded)) return blocked('It says nothing visible changes, but a page looks different');
  return blocked(verdict === 'fail' ? 'The proof fails' : "Part of the proof couldn't be checked");
}

function withoutProof(allowed: boolean, checks: Checks): Standing {
  return allowed ? { ...READY, why: checks !== 'passed' ? `${NO_PROOF}, and no checks` : `${NO_PROOF}, checks are green` } : blocked(NO_PROOF);
}

function byProof(proof: Proof, mergeWithoutProof: boolean, checks: Checks): Standing {
  if (proof.kind === 'results') return byResults(proof.results);
  if (proof.kind === 'versions') return blocked(proof.versions.clip ? 'It asks which version to build' : "Its versions can't be compared yet");
  if (proof.kind === 'broken') return blocked(proof.why);
  if (proof.kind === 'pending') return finished(checks) ? blocked('Its checks are done, but there is no proof for this commit') : waiting('No proof for this commit yet');
  return proof.kind === 'none' ? withoutProof(mergeWithoutProof, checks) : READY;
}

export interface Evidence {
  mergeState: string;
  waitsForMyReview: boolean;
  checks: Checks;
  proof: Proof;
  mergeWithoutProof: boolean;
}

function byMergeState({ mergeState, waitsForMyReview, checks }: Pick<Evidence, 'mergeState' | 'waitsForMyReview' | 'checks'>): Standing {
  if (finished(checks) && waitsForMyReview) return READY;
  if (!waitsForMyReview && checks === 'none' && mergeState === 'blocked') return blocked('GitHub still needs a check or a review');
  if (finished(checks) && mergeState === 'blocked') return blocked('Checks are done, but a branch rule or a review on GitHub still blocks it');
  return BY_MERGE_STATE[mergeState] ?? waiting('GitHub is still working out if it can merge');
}

export function standing({ mergeState, waitsForMyReview, checks, proof, mergeWithoutProof }: Evidence): Standing {
  const proven = byProof(proof, mergeWithoutProof, checks);
  if (proven.state === 'blocked') return proven;
  if (checks === 'failed') return blocked('A check failed');
  if (proven.state === 'waiting') return proven;
  if (checks === 'running') return waiting('Checks are running');
  const merging = byMergeState({ mergeState, waitsForMyReview, checks });
  return merging.state === 'ready' ? proven : merging;
}
