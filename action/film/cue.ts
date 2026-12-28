import type { Page } from 'playwright';

const heardOn = new WeakMap<Page, () => void>();

export const onCue = (page: Page, heard: () => void): void => { heardOn.set(page, heard); };

export const cue = (page: Page): void => heardOn.get(page)?.();
