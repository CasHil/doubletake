import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { record } from '../../action/record.ts';
import { parsePage } from '../../format/criteria.ts';
import type { StartApp } from '../../action/app/start.ts';
import type { Results } from '../../format/results.ts';
import { shopWith } from './shop.ts';
import { ROOT } from './stamps.ts';

interface Story {
  criteria: string;
  base: StartApp;
  pr: StartApp;
  pages?: string[];
  saves: Record<string, string>;
}

const CLIPS = join(ROOT, 'review/demo/clips');
const DESKTOP = { width: 640, height: 360 };
const COPY = `   - When click "Copy link"
   - Then see "Link copied"`;
const COUNT = `1. **The number of results shows after filtering**
   Given /chairs (dark)
   - When choose "Green" in "Colour"
   - Then see "2 chairs"
   - And not see "Olm chair"`;

const doesNotStart: StartApp = () => Promise.reject(new Error("The app didn't start"));

const STORIES: Record<string, Story> = {
  copy: {
    criteria: `1. **Copying a link confirms the copy**\n   Given /linden-chair\n${COPY}\n   - And not see "Copy failed"\n2. **The confirmation fits on a phone**\n   Given /linden-chair (phone)\n${COPY}`,
    base: shopWith([]),
    pr: shopWith(['copy']),
    saves: { 'copy.webp': '1-stacked.webp', 'copy-phone.webp': '2-stacked.webp' },
  },
  filter: {
    criteria: `1. **Choosing Green leaves only green chairs**
   Given /chairs
   - When choose "Green" in "Colour"
   - Then see "Linden chair"
   - And not see "Olm chair"`,
    base: shopWith([]),
    pr: shopWith(['filter']),
    pages: ['/ (phone)'],
    saves: { 'filter.webp': '1-stacked.webp', 'home-before.png': 'page-1-before.png', 'home-after.png': 'page-1-after.png', 'home-spot-before.png': 'page-1-spot-1-before.png', 'home-spot-after.png': 'page-1-spot-1-after.png', 'home-spot.webp': 'page-1-spot-1.webp' },
  },
  count: { criteria: COUNT, base: shopWith(['filter']), pr: shopWith(['filter', 'count']), saves: { 'count.webp': '1-stacked.webp' } },
  unstarted: { criteria: COUNT, base: doesNotStart, pr: shopWith(['filter', 'count']), saves: { 'count-after.webp': '1-after.webp' } },
  menu: {
    criteria: `1. **The menu closes when you choose a page**
   Given /chairs (phone)
   - When click "Menu"
   - And click "Tables"
   - Then not see "Lamps"`,
    base: shopWith([]),
    pr: shopWith([]),
    saves: { 'menu.webp': '1-stacked.webp' },
  },
};

const everyClipHolds = ({ criteria }: Results): boolean => criteria.every(({ after }) => after?.held === true);

export const reviewClips = Object.values(STORIES).flatMap(({ saves }) => Object.keys(saves)).map((file) => `review/demo/clips/${file}`);

export async function filmReviewClips(folder: string): Promise<void> {
  await Promise.all(Object.entries(STORIES).map(async ([name, { criteria, base, pr, pages = [], saves }]) => {
    const out = join(folder, name);
    const results = await record({ body: `## Criteria\n\n${criteria}`, sha: '3f9c2ab', baseSha: '8d41c07', preview: null, base, pr, setup: null, pages: pages.map(parsePage), out, desktop: DESKTOP });
    if (!everyClipHolds(results)) throw new Error(`"${name}" should hold after the change: ${JSON.stringify(results.criteria)}`);
    for (const [clip, made] of Object.entries(saves)) copyFileSync(join(out, made), join(CLIPS, clip));
  }));
}
