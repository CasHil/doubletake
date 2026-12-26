import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseCriteria, type Criterion } from '../../format/criteria.ts';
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
