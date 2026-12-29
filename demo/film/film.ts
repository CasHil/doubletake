import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { filmBill } from './bill.ts';
import { filmReviewClips, reviewClips } from './review.ts';
import { filmReviewApp } from './review-app.ts';
import { ROOT, stampOf, type Demo } from './stamps.ts';

interface Filmed extends Demo {
  film: (folder: string) => Promise<void>;
}

const STAMPS = join(ROOT, 'demo/film/stamps.json');
const RECORDER = ['action/browser', 'action/film', 'action/sight', 'action/steps'];

export const demos: Record<string, Filmed> = {
  bill: {
    madeFrom: [...RECORDER, 'demo/app', 'demo/changes', 'demo/film/bill.ts', 'demo/film/pictures.ts'],
    makes: [
      ...['split', 'broken', 'same'].flatMap((name) => [`docs/images/clip-${name}.webp`, `docs/images/clip-${name}-still.webp`]),
      'docs/images/split.webp',
      'docs/images/social.png',
    ],
    film: filmBill,
  },
  'review-clips': {
    madeFrom: [...RECORDER, 'action/compare', 'demo/film/review.ts', 'demo/film/shop.ts'],
    makes: reviewClips,
    film: filmReviewClips,
  },
  'review-app': {
    madeFrom: ['review/app', 'review/demo', 'demo/film/review-app.ts', 'demo/film/pictures.ts'],
    makes: ['docs/images/review-phone.webp', 'docs/images/review-phone-still.webp'],
    film: filmReviewApp,
  },
};

const readStamps = (): Record<string, string> => z.record(z.string(), z.string()).parse(JSON.parse(readFileSync(STAMPS, 'utf8')));

export function outdated(stamps = readStamps()): string[] {
  return Object.entries(demos).filter(([name, demo]) => stamps[name] !== stampOf(demo)).map(([name]) => name);
}

async function filmAgain(names: string[]): Promise<void> {
  for (const [name, demo] of Object.entries(demos).filter(([one]) => names.includes(one))) {
    const folder = mkdtempSync(join(tmpdir(), `doubletake-${name}-`));
    try {
      await demo.film(folder);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
    writeFileSync(STAMPS, `${JSON.stringify({ ...readStamps(), [name]: stampOf(demo) }, null, 2)}\n`);
    console.log(`Filmed again, look at them before you commit:\n${demo.makes.map((file) => `  ${file}`).join('\n')}`);
  }
}

if (import.meta.main) {
  const asked = process.argv.slice(2);
  const names = asked.length > 0 ? asked : outdated();
  const unknown = names.filter((name) => !(name in demos));
  if (unknown.length > 0) throw new Error(`No demo is called ${unknown.join(', ')}. There is ${Object.keys(demos).join(', ')}.`);
  await filmAgain(names);
  if (names.length === 0) console.log('Every clip and picture was made with the code as it is now.');
}
