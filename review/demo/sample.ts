import { fakePr, type FakePr } from './github.ts';
import { passing, threeVersions } from './results.ts';

const take = (clip: string | null, held: boolean | null, error: string | null = null): object => ({ clip, held, error });

interface Sample {
  title: string;
  clips: string;
  options?: object;
}

const shown = (n: number, { title, clips, options = {} }: Sample): object => ({
  n, title, path: '/chairs', options, steps: [], verdict: 'pass', reason: null,
  before: take(null, false, 'Not on the page.'), after: take(null, true), both: { sideBySide: `${clips}.webp`, stacked: `${clips}.webp` },
});

const changed = (...names: string[]): { filename: string; status: string }[] => names.map((filename) => ({ filename, status: 'modified' }));

const pages = (different: string[], same: string[]): { pages: object[] } => ({ pages: [
  ...different.map((path) => ({ path, options: { phone: true }, look: 'different', reason: null, before: 'home-before.png', after: 'home-after.png', spots: [{ before: 'home-spot-before.png', after: 'home-spot-after.png', clip: 'home-spot.webp' }], words: [{ kind: 'added', text: 'All colours' }] })),
  ...same.map((path) => ({ path, options: {}, look: 'same', reason: null, before: null, after: null })),
] });

const SHOP = 'acme/shop';
const ALREADY = "Already holds on the base branch, so it doesn't show this change. Write the criterion from what should be new.";
const NOT_STARTED = "The app didn't start on the base branch, so there is nothing to compare with.";

const copy = passing([
  shown(1, { title: 'Copying a link confirms the copy', clips: 'copy' }),
  shown(2, { title: 'The confirmation fits on a phone', clips: 'copy-phone', options: { phone: true } }),
], { preview: 'https://preview.example.com' });

const failing = passing([
  { ...shown(1, { title: 'The menu closes when you choose a page', clips: 'menu', options: { phone: true } }), before: take(null, true), verdict: 'fail', reason: ALREADY },
]);

const unchecked = passing([
  { ...shown(1, { title: 'The chair filter counts the results', clips: 'count', options: { dark: true, locale: 'nl' } }), before: take(null, null, NOT_STARTED), after: take('count-after.webp', true), both: null, verdict: 'unchecked', reason: NOT_STARTED },
]);

const words = [
  '@@ -4,7 +4,7 @@', ' ## Returns', ' ',
  '-You can return a chair within 14 days, if you still have the box. We pay the shipping.',
  '+You can return a chair within 30 days, with or without the box. We pay the shipping.',
  ' ', ' A lamp needs its box.',
];

export const samplePrs = (): FakePr[] => [
  fakePr({ repo: SHOP, number: 128, title: 'Confirm when a product link is copied', head: 'copy-link', files: changed('src/share/copy-link.ts', 'src/share/copy-link.test.ts'), results: copy, body: '## Summary\nCopying a product link now says "Link copied" next to the button, on every screen size. Until now nothing happened on screen, so people pressed the button again and again to be sure.' }),
  fakePr({ repo: SHOP, number: 131, title: 'Filter chairs by colour', head: 'colour-filter', files: changed('src/chairs/filter.ts', 'src/chairs/filter.test.ts', 'package.json'), behind: 3, results: passing([shown(1, { title: 'Choosing Green leaves only green chairs', clips: 'filter' })], pages(['/', '/sale'], ['/chairs', '/lamps'])), body: '## Summary\nAdds a colour filter above the chairs.' }),
  fakePr({ repo: SHOP, number: 132, title: 'Show how many chairs a filter leaves', head: 'result-count', files: changed('src/chairs/list.ts'), base: 'colour-filter', results: passing([shown(1, { title: 'The number of results shows after filtering', clips: 'count', options: { dark: true } })]), body: '## Summary\nShows the number of results next to the heading.' }),
  fakePr({ repo: SHOP, number: 126, title: 'Close the phone menu after choosing a page', head: 'close-menu', results: failing, body: '## Summary\nThe phone menu now closes by itself.' }),
  fakePr({ repo: SHOP, number: 124, title: 'Move the chair pages to the new router', head: 'router', results: unchecked, body: '## Summary\nMoves the chair pages to the new router. Nothing should look different.' }),
  fakePr({ repo: SHOP, number: 133, title: 'Update the build tools', head: 'build-tools', files: changed('package.json', 'pnpm-lock.yaml', '.github/workflows/ci.yml'), results: passing([], pages([], ['/', '/chairs', '/lamps'])), checks: null, body: '## Summary\nUpdates the build tools to their latest versions.' }),
  fakePr({ repo: SHOP, number: 135, title: 'Give people 30 days to return a chair', head: 'returns', files: [{ filename: 'docs/returns.md', status: 'modified', changes: 2, patch: words.join('\n') }], body: '## Summary\nThe return period goes from 14 to 30 days, and the box is no longer needed.' }),
  fakePr({ repo: SHOP, number: 136, title: 'Split the chair page into smaller files', head: 'split-chairs', files: changed('src/chairs/page.ts', 'src/chairs/page.test.ts'), results: passing([], { ...pages([], ['/', '/chairs', '/lamps']), none: 'only code moves' }), body: '## Summary\nSplits the code of the chair page into smaller files.' }),
  fakePr({ repo: SHOP, number: 138, title: 'Split the bill', head: 'split-the-bill', files: changed('src/bill.ts'), versions: threeVersions(), checks: 'failure', body: '## Summary\nThree ways to split the bill.' }),
  fakePr({ repo: 'acme/api', number: 57, title: 'Return prices in cents', head: 'cents', files: changed('migrations/0042_cents.sql', 'src/prices.ts'), body: '## Summary\nThe price endpoint returns whole cents.' }),
];

export const WITHOUT_DOUBLETAKE = ['acme/api'];
