import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { parseStep } from '../../format/criteria.ts';
import { withBrowser } from '../browser.ts';
import type { Spot } from '../focus.ts';
import { showCursor } from '../overlay.ts';
import { open, watchRequests } from '../page.ts';
import { runStep } from '../steps.ts';
import { withApp } from './app.ts';

export interface Player {
  page: Page;
  spots: Spot[];
  play: (...sources: string[]) => Promise<void>;
}

export const onPage = (changed: boolean, use: (player: Player) => Promise<void>): Promise<void> =>
  withApp(changed, (origin) => withBrowser(async (browser) => {
    const page = await browser.newPage();
    watchRequests(page);
    await open(page, origin, '/');
    const spots: Spot[] = [];
    const play = async (...sources: string[]): Promise<void> => {
      for (const source of sources) {
        const step = parseStep(source);
        assert.ok(!('error' in step));
        await showCursor(page);
        await runStep(page, step, origin, (spot) => spots.push(spot));
      }
    };
    await use({ page, spots, play });
  }));

export const onHtml = (html: string, use: (player: Player) => Promise<void>): Promise<void> =>
  onPage(true, async (player) => {
    await player.page.setContent(html);
    await use(player);
  });

export const isSeen = async (html: string, text = 'Saved'): Promise<void> => {
  await onHtml(html, ({ play }) => assert.doesNotReject(play(`see "${text}"`), html));
  await onHtml(html, ({ play }) => assert.rejects(play(`not see "${text}"`), /but it is on the page/, html));
};
