import { createRequire } from 'node:module';
import { chromium, type Browser, type LaunchOptions } from 'playwright';
import { z } from 'zod';

export const { version: PLAYWRIGHT_VERSION } = z.object({ version: z.string() }).parse(createRequire(import.meta.url)('playwright/package.json'));
const MISSING = `No browser found. Install Chrome, or run: npx playwright@${PLAYWRIGHT_VERSION} install chromium`;

const launches = (): LaunchOptions[] => {
  const executablePath = process.env['CHROMIUM_PATH'];
  return executablePath ? [{ executablePath }] : [{}, { channel: 'chrome' }];
};

export async function withInstalledBrowser<T>(use: (browser: Browser, launch: LaunchOptions) => Promise<T>): Promise<T> {
  for (const launch of launches()) {
    const browser = await chromium.launch(launch).catch(() => null);
    if (browser === null) continue;
    try {
      return await use(browser, launch);
    } finally {
      await browser.close();
    }
  }
  throw new Error(MISSING);
}
