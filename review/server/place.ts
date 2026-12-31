import { asksAboutText, type Settings } from '../settings.ts';
import type { Card, CriterionCard, Place } from '../shared/card.ts';

type Placed = Pick<Card, 'repo' | 'proof' | 'state' | 'onto' | 'approved' | 'sentBack'>;

const showsNew = ({ options, end }: CriterionCard): boolean => !options.includes('kept') || end?.look === 'different';

function somethingToCompare({ kind, criteria, pages }: Card['proof']): boolean {
  if (kind === 'results') return criteria.some(showsNew) || pages.some(({ look }) => look === 'different');
  return kind === 'text' || kind === 'pending';
}

function leftOut({ repo, proof }: Placed, settings: Settings, fromFork: boolean): boolean {
  if (settings.nothingToCompare === 'hide' && !fromFork && !somethingToCompare(proof)) return true;
  const paths = proof.text.flatMap(({ path, from }) => (from === null ? [path] : [path, from]));
  return proof.kind === 'text' && !asksAboutText(settings, repo, paths);
}

const asksToPick = ({ proof }: Placed, mergeState: string): boolean => proof.versions !== null && !['dirty', 'draft'].includes(mergeState);

interface On {
  fromFork: boolean;
  mergeState: string;
}

export function placeOf(card: Placed, settings: Settings, { fromFork, mergeState }: On): Place {
  const settled = card.approved || card.sentBack || card.onto !== null;
  if (!settled && asksToPick(card, mergeState)) return 'ready';
  if (settled || card.state === 'blocked' || leftOut(card, settings, fromFork)) return 'hidden';
  return card.state === 'ready' ? 'ready' : 'checking';
}
