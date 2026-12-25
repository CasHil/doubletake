import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { appAt, appFrom, type StartApp } from './apps.ts';
import { APP_NAME } from '../format/criteria.ts';
import { CouldNotRun } from './errors.ts';
import type { AppOfMany } from './which-app.ts';

const optional = z.string().optional().transform((value) => value?.trim() || null);
const seconds = z.coerce.number().positive().transform((value) => value * 1000);

const recordSettings = z.object({
  DOUBLETAKE_BASE_URL: optional,
  DOUBLETAKE_PR_URL: optional,
  DOUBLETAKE_START: optional,
  DOUBLETAKE_BUILD: optional,
  DOUBLETAKE_WORKING_DIRECTORY: z.string().default('.'),
  DOUBLETAKE_PORT: z.coerce.number().int().min(1).max(65_535),
  DOUBLETAKE_READY_PATH: z.string().startsWith('/'),
  DOUBLETAKE_BUILD_TIMEOUT: seconds,
  DOUBLETAKE_START_TIMEOUT: seconds,
  DOUBLETAKE_SETUP: optional,
  DOUBLETAKE_PAGES: optional,
  DOUBLETAKE_APP: optional,
  DOUBLETAKE_APPS: optional,
  DOUBLETAKE_CHECKOUTS: z.string().min(1),
  DOUBLETAKE_OUT: z.string().min(1),
});

const publishSettings = z.object({
  DOUBLETAKE_OUT: z.string().min(1),
  DOUBLETAKE_BRANCH: z.string().min(1),
  DOUBLETAKE_TOKEN: z.string().min(1),
  GITHUB_API_URL: z.url(),
  GITHUB_SERVER_URL: z.url(),
  GITHUB_REPOSITORY: z.string().includes('/'),
});

const checkSettings = z.object({
  DOUBLETAKE_DESCRIPTION: z.string().min(1),
  DOUBLETAKE_TOKEN: z.string().min(1),
  GITHUB_API_URL: z.url(),
  GITHUB_REPOSITORY: z.string().includes('/'),
});

const repo = z.object({ full_name: z.string() });

const pullRequestEvent = z.object({
  pull_request: z.object({
    number: z.number().int().positive(),
    body: z.string().nullable(),
    head: z.object({ sha: z.string(), repo: repo.nullable() }),
    base: z.object({ sha: z.string(), repo }),
  }),
});

interface PullRequest {
  number: number;
  body: string;
  sha: string;
  baseSha: string;
}

function currentDescription(): string | null {
  const file = process.env['DOUBLETAKE_DESCRIPTION'];
  return file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

export function readPullRequest(): PullRequest {
  const event = pullRequestEvent.safeParse(JSON.parse(fs.readFileSync(process.env['GITHUB_EVENT_PATH'] ?? '', 'utf8')));
  if (!event.success) throw new Error('Doubletake only runs on pull requests. Use "on: pull_request" in the workflow.');
  const { number, body, head, base } = event.data.pull_request;
  if (head.repo?.full_name !== base.repo.full_name) {
    throw new Error(
      "Not played: this pull request comes from a fork. Its token can't publish clips, and its code shouldn't run next to your secrets. " +
        'To skip forks, add "if: github.event.pull_request.head.repo.full_name == github.repository" to the job.',
    );
  }
  return { number, body: currentDescription() ?? body ?? '', sha: head.sha, baseSha: base.sha };
}

export type RecordSettings = z.infer<typeof recordSettings>;

export const readRecordSettings = (): RecordSettings => recordSettings.parse(process.env);

export const readCheckSettings = (): z.infer<typeof checkSettings> => checkSettings.parse(process.env);

export const readPublishSettings = (): z.infer<typeof publishSettings> => publishSettings.parse(process.env);

export function appOfMany(name: string | null, list: string | null): AppOfMany | null {
  if (name === null && list === null) return null;
  const all = [...new Set((list ?? '').split(',').map((one) => one.trim()).filter(Boolean))];
  if (name === null || !all.includes(name)) throw new Error('For more than one app, set "app" to the name of this one and "apps" to all names, such as "app: shop" and "apps: shop, admin".');
  const odd = all.find((one) => !APP_NAME.test(one));
  if (odd !== undefined) throw new Error(`"${odd}" can't be the name of an app. Use at most 40 small letters, digits and dashes.`);
  return { name, all };
}

export const setupFile = ({ DOUBLETAKE_SETUP: file, DOUBLETAKE_CHECKOUTS: checkouts }: RecordSettings): string | null =>
  file === null ? null : path.resolve(checkouts, 'pr', file);

export function startFor(side: 'base' | 'pr', settings: RecordSettings): StartApp {
  const address = side === 'base' ? settings.DOUBLETAKE_BASE_URL : settings.DOUBLETAKE_PR_URL;
  const ready = { path: settings.DOUBLETAKE_READY_PATH, loginAllowed: settings.DOUBLETAKE_SETUP !== null };
  if (address !== null) return appAt(address, ready);
  if (settings.DOUBLETAKE_START === null) return () => Promise.reject(new CouldNotRun(`There is no app to play: set "${side}-url" or "start".`));
  return appFrom({
    directory: path.resolve(settings.DOUBLETAKE_CHECKOUTS, side, settings.DOUBLETAKE_WORKING_DIRECTORY),
    build: settings.DOUBLETAKE_BUILD,
    start: settings.DOUBLETAKE_START,
    port: settings.DOUBLETAKE_PORT,
    ready,
    buildTimeout: settings.DOUBLETAKE_BUILD_TIMEOUT,
    startTimeout: settings.DOUBLETAKE_START_TIMEOUT,
  });
}
