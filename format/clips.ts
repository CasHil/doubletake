export const CLIPS_REFS = 'refs/doubletake/pr-';

export const clipsRef = (pr: number): string => `${CLIPS_REFS}${pr}`;

export const clipsFolder = (pr: number, sha: string): string => `pr-${pr}/${sha.slice(0, 7)}`;
