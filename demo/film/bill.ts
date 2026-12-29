import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { appFrom, type StartApp } from '../../action/app/start.ts';
import type { Size } from '../../action/film/take.ts';
import { record } from '../../action/record.ts';
import type { Verdict } from '../../format/results.ts';
import { ROOT } from './stamps.ts';
import { makeSocialPicture, saveLastFrame } from './pictures.ts';

interface Clip {
  name: string;
  change: 'split' | 'tip';
  verdict: Verdict;
  desktop: Size;
  mistake?: [right: string, wrong: string];
}

const SPLIT: Clip = { name: 'split', change: 'split', verdict: 'pass', desktop: { width: 640, height: 360 } };
const CLIPS: Clip[] = [
  SPLIT,
  { name: 'broken', change: 'split', verdict: 'fail', desktop: { width: 520, height: 360 }, mistake: ['total / people', 'total * people'] },
  { name: 'same', change: 'tip', verdict: 'fail', desktop: { width: 520, height: 240 } },
];
const FIRST_PORT = 4870;

const startAt = (directory: string, port: number): StartApp =>
  appFrom({ directory, build: null, start: 'node server.ts', port, ready: { path: '/', loginAllowed: false }, buildTimeout: 60_000, startTimeout: 60_000 });

function copyApp(folder: string, { change, mistake }: Clip): Record<'base' | 'pr', string> {
  const [base, pr] = [join(folder, 'base'), join(folder, 'pr')];
  for (const copy of [base, pr]) cpSync(join(ROOT, 'demo/app'), copy, { recursive: true });
  execFileSync('git', ['apply', join(ROOT, 'demo/changes', change, 'change.patch')], { cwd: pr });
  if (mistake) {
    const page = readFileSync(join(pr, 'page.ts'), 'utf8');
    if (!page.includes(mistake[0])) throw new Error(`The page of "${change}" has no "${mistake[0]}" to get wrong.`);
    writeFileSync(join(pr, 'page.ts'), page.replace(...mistake));
  }
  return { base, pr };
}

const firstCriterion = (change: string): string => readFileSync(join(ROOT, 'demo/changes', change, 'description.md'), 'utf8').split('\n2. ')[0] ?? '';

async function film(clip: Clip, port: number, folder: string): Promise<string> {
  mkdirSync(folder);
  const { base, pr } = copyApp(folder, clip);
  const out = join(folder, 'out');
  const sides = { base: startAt(base, port), pr: startAt(pr, port) };
  const { criteria } = await record({ body: firstCriterion(clip.change), sha: '3f9c2ab', baseSha: '8d41c07', preview: null, ...sides, setup: null, pages: [], out, desktop: clip.desktop });
  if (criteria.length !== 1 || criteria[0]?.verdict !== clip.verdict) throw new Error(`"${clip.name}" should ${clip.verdict}: ${JSON.stringify(criteria)}`);
  return out;
}

export async function filmBill(folder: string): Promise<void> {
  const images = join(ROOT, 'docs/images');
  await Promise.all(CLIPS.map(async (clip, i) => {
    const out = await film(clip, FIRST_PORT + i, join(folder, clip.name));
    copyFileSync(join(out, '1-stacked.webp'), join(images, `clip-${clip.name}.webp`));
    await saveLastFrame(join(out, '1-stacked.webp'), join(images, `clip-${clip.name}-still.webp`));
    if (clip === SPLIT) copyFileSync(join(out, '1-side-by-side.webp'), join(images, 'split.webp'));
  }));
  await makeSocialPicture(join(images, 'clip-split-still.webp'), join(images, 'social.png'));
}
