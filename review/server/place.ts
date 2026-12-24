import { asksAboutText, type Settings } from '../settings.ts';
import type { Card, CriterionCard, Place } from '../shared/card.ts';

const showsNew = ({ options }: CriterionCard): boolean => !options.includes('kept');

function somethingToCompare({ kind, criteria, pages }: Card['proof']): boolean {
  if (kind === 'results') return criteria.some(showsNew) || pages.some(({ look }) => look === 'different');
  return kind === 'text' || kind === 'pending';
}

function leftOut({ repo, proof }: Pick<Card, 'repo' | 'proof'>, settings: Settings): boolean {
  if (settings.nothingToCompare === 'hide' && !somethingToCompare(proof)) return true;
  const paths = proof.text.flatMap(({ path, from }) => (from === null ? [path] : [path, from]));
  return proof.kind === 'text' && !asksAboutText(settings, repo, paths);
}

type Placed = Pick<Card, 'repo' | 'proof' | 'state' | 'onto' | 'approved' | 'sentBack'>;

export function placeOf(card: Placed, settings: Settings, fromFork: boolean): Place {
  const settled = card.approved || card.sentBack || card.onto !== null;
  if (settled || card.state === 'blocked' || (!fromFork && leftOut(card, settings))) return 'hidden';
  return card.state === 'ready' ? 'ready' : 'checking';
}
