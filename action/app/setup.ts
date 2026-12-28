import { pathToFileURL } from 'node:url';
import type { BrowserContext, Page } from 'playwright';
import { z } from 'zod';
import type { PageOptions } from '../../format/criteria.ts';
import { withBrowser } from '../browser/launch.ts';
import { CouldNotRun, messageOf } from '../errors.ts';
import { contextOptions, within, type StorageState } from '../film/take.ts';

const SETUP_TIMEOUT = 60_000;

export interface SetupInput {
  page: Page;
  context: BrowserContext;
  origin: string;
  options: PageOptions;
}

type Setup = (input: SetupInput) => unknown;

export type StateFor = (options: PageOptions) => Promise<StorageState | null>;

const setupModule = z.object({ default: z.custom<Setup>((value) => typeof value === 'function', 'The setup script needs a function as its default export.') });

async function runSetup(file: string, origin: string, options: PageOptions): Promise<StorageState> {
  const setup = setupModule.parse(await import(pathToFileURL(file).href)).default;
  return withBrowser(async (browser) => {
    const context = await browser.newContext(contextOptions(options));
    const page = await context.newPage();
    await within(Promise.resolve(setup({ page, context, origin, options })), SETUP_TIMEOUT);
    return context.storageState({ indexedDB: true });
  });
}

export function setupStates(file: string | null, origin: string): StateFor {
  if (file === null) return () => Promise.resolve(null);
  const states = new Map<string, Promise<StorageState>>();
  return ({ phone, dark, locale }) => {
    const options: PageOptions = { ...(phone ? { phone } : {}), ...(dark ? { dark } : {}), ...(locale ? { locale } : {}) };
    const key = JSON.stringify(options);
    const state = states.get(key) ?? runSetup(file, origin, options).catch((error: unknown) => {
      console.error(`The setup script failed on ${origin}: ${messageOf(error)}`);
      throw new CouldNotRun('The setup script failed. The log says why.', { cause: error });
    });
    states.set(key, state);
    return state;
  };
}
