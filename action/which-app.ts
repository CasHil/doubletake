import { STATES_APP, type Criterion } from '../format/criteria.ts';

export interface AppOfMany {
  name: string;
  all: string[];
}

export interface Numbered {
  n: number;
  criterion: Criterion;
}

function problemOf({ path, options }: Criterion, one: AppOfMany | null): string | null {
  if (one === null) return options.app === undefined ? null : `It names the app "${options.app}", but the workflow has no "app" input. Set "app" and "apps", or leave it out.`;
  const example = `Given ${path ?? '/'} (${STATES_APP} ${one.name})`;
  if (options.app === undefined) return `This repository has more than one app, so say which one it is about, such as "${example}". The apps are ${one.all.join(', ')}.`;
  return one.all.includes(options.app) ? null : `There is no app "${options.app}". The apps are ${one.all.join(', ')}.`;
}

export function shareOf(numbered: Numbered[], one: AppOfMany | null): Numbered[] {
  return numbered
    .map(({ n, criterion }) => ({ n, criterion: { ...criterion, error: criterion.error ?? problemOf(criterion, one) } }))
    .filter(({ criterion }) => one === null || criterion.error !== null || criterion.options.app === one.name);
}
