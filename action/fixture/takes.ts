import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseCriteria, type Criterion } from '../../format/criteria.ts';
import type { Take } from '../../format/results.ts';
import { newFraming } from '../film/close-up.ts';
import { editTogether } from '../film/edit.ts';
import { filmTake, type Scene } from '../film/take.ts';
import { removeFolder } from '../remove.ts';
import { watchClips } from './clip.ts';

export const out = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-take-'));
process.on('exit', () => { if (!process.env['KEEP_CLIPS']) fs.rmSync(out, { recursive: true, force: true }); });

export const clipAt = (name: string): string => path.join(out, name);

export function criterion(given: string, ...steps: string[]): Criterion {
  const parsed = parseCriteria(`## Criteria\n1. A title\n   Given ${given}\n${steps.map((step) => `   - ${step}`).join('\n')}`).criteria[0];
  assert.ok(parsed);
  return parsed;
}

export const widthsOf = async (...names: string[]): Promise<number[]> => (await watchClips(names.map(clipAt))).map(({ width }) => width);

export async function recordTake(played: Criterion, { clip, look = newFraming(), ...scene }: Omit<Scene, 'folder'> & { clip: string }): Promise<Take> {
  const folder = fs.mkdtempSync(path.join(out, '.film-'));
  try {
    const { take, reel } = await filmTake(played, { ...scene, look, folder });
    if (!reel) return take;
    await editTogether([{ reel, file: clip }], look);
    return { ...take, clip: path.basename(clip) };
  } finally {
    await removeFolder(folder);
  }
}
