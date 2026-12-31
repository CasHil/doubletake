import { readFileSync } from 'node:fs';
import { versions } from '../../format/versions.ts';
import { FORMAT_VERSION } from '../../format/results.ts';

export const passing = (criteria: object[] = [], extra: object = {}): object =>
  ({ version: FORMAT_VERSION, baseSha: null, preview: null, problems: [], none: criteria.length > 0 ? null : 'only the build changes', criteria, pages: [], ...extra });

const FILMED = versions.omit({ sha: true }).parse(JSON.parse(readFileSync(new URL('clips/versions.json', import.meta.url), 'utf8')));

export const threeVersions = (extra: object = {}): object => ({ ...FILMED, ...extra });

export const looksTheSame = (): object => passing([], { pages: [{ path: '/', options: {}, look: 'same', reason: null, before: null, after: null }] });

export const showsNew = (): object => passing([{
  n: 1, title: 'x', path: '/', options: {}, steps: [], verdict: 'pass', reason: null,
  before: { clip: null, held: false, error: null }, after: { clip: null, held: true, error: null },
}]);
