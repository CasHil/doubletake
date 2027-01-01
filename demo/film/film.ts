import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { filmBill } from './bill.ts';
import { filmFirstPage } from './first-page.ts';
import { filmRealApps } from './real-apps.ts';
import { filmReviewClips, reviewClips } from './review.ts';
import { filmReviewApp } from './review-app.ts';
import { filmVersions } from './versions.ts';
import { filmVideo } from './video.ts';
import { firstPageDemos } from '../../docs/first-page.ts';
import { ROOT, stampOf, type Demo } from './stamps.ts';

interface Filmed extends Demo {
  film: (folder: string) => Promise<void>;
}

const STAMPS = join(ROOT, 'demo/film/stamps.json');

export const demos: Record<string, Filmed> = {
  bill: {
    script: 'demo/film/bill.ts',
    shows: ['demo/app', 'demo/changes', 'docs/icon.svg'],
    makes: [
      ...['split', 'broken', 'same'].flatMap((name) => [`docs/images/clip-${name}.webp`, `docs/images/clip-${name}-still.webp`]),
      ...['light', 'dark'].flatMap((scheme) => [`docs/images/comment-${scheme}.webp`, `docs/images/comment-${scheme}-still.webp`]),
      'docs/images/split.webp',
      'docs/images/social.png',
    ],
    film: filmBill,
  },
  'first-page': {
    script: 'demo/film/first-page.ts',
    shows: ['demo/app/display.woff2', 'demo/app/text.woff2'],
    makes: firstPageDemos.flatMap(({ slug }) => ['', '-still', '-preview'].map((kind) => `docs/images/${slug}${kind}.webp`)),
    film: filmFirstPage,
  },
  'review-clips': {
    script: 'demo/film/review.ts',
    shows: [],
    makes: reviewClips,
    film: filmReviewClips,
  },
  versions: {
    script: 'demo/film/versions.ts',
    shows: ['demo/app', 'demo/changes/versions'],
    makes: ['review/demo/clips/versions.webp', 'review/demo/clips/versions.json'],
    film: filmVersions,
  },
  'review-app': {
    script: 'demo/film/review-app.ts',
    shows: ['review/app', 'review/demo'],
    makes: ['docs/images/review-phone.webp', 'docs/images/review-phone-still.webp'],
    film: filmReviewApp,
  },
  video: {
    script: 'demo/film/video.ts',
    shows: ['demo/app', 'demo/changes/split', 'docs/pages/video.md'],
    makes: ['docs/images/demo.mp4', 'docs/images/demo-still.webp'],
    film: filmVideo,
  },
  'real-apps': {
    script: 'demo/film/real-apps.ts',
    shows: [],
    makes: ['docs/pages/demos.md'],
    film: filmRealApps,
  },
};

const readStamps = (): Record<string, string> => z.record(z.string(), z.string()).parse(JSON.parse(readFileSync(STAMPS, 'utf8')));

export function outdated(stamps = readStamps()): string[] {
  return Object.entries(demos).filter(([name, demo]) => stamps[name] !== stampOf(demo)).map(([name]) => name);
}

async function filmAgain(name: string, demo: Filmed): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), `doubletake-${name}-`));
  try {
    await demo.film(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  writeFileSync(STAMPS, `${JSON.stringify({ ...readStamps(), [name]: stampOf(demo) }, null, 2)}\n`);
  console.log(`Filmed again, look at them before you commit:\n${demo.makes.map((file) => `  ${file}`).join('\n')}`);
}

if (import.meta.main) {
  const asked = process.argv.slice(2);
  const unknown = asked.filter((name) => !(name in demos));
  if (unknown.length > 0) throw new Error(`No demo is called ${unknown.join(', ')}. There is ${Object.keys(demos).join(', ')}.`);
  for (const [name, demo] of Object.entries(demos)) if (asked.includes(name) || (asked.length === 0 && outdated().includes(name))) await filmAgain(name, demo);
  console.log(outdated().length === 0 ? 'Every clip and picture was made with the code as it is now.' : `Still to film: ${outdated().join(', ')}.`);
}
