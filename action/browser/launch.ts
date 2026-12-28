import { chromium, type Browser } from 'playwright';
import { CouldNotRun, firstLine } from '../errors.ts';

export async function withBrowser<T>(use: (browser: Browser) => Promise<T>, args: string[] = []): Promise<T> {
  const executablePath = process.env['CHROMIUM_PATH'];
  let browser: Browser;
  try {
    browser = await chromium.launch({ args, ...(executablePath ? { executablePath } : {}) });
  } catch (error) {
    throw new CouldNotRun(`The browser didn't start: ${firstLine(error)}`, { cause: error });
  }
  try {
    return await use(browser);
  } finally {
    await browser.close().catch(() => undefined);
  }
}
