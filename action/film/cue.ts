import type { Page } from 'playwright';

type Cue = 'finds' | 'aims' | 'arrives' | 'acts';

const heardOn = new WeakMap<Page, (cue: Cue) => void>();

export const onCue = (page: Page, heard: (cue: Cue) => void): void => { heardOn.set(page, heard); };

export const cue = (page: Page, which: Cue = 'acts'): void => heardOn.get(page)?.(which);
