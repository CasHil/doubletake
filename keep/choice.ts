import type { Criterion } from '../format/criteria.ts';

export interface Given {
  check: string | undefined;
  app: string | undefined;
}

export interface Choice {
  n: number;
  url: string;
}

export function originOf(option: string, address: string): string {
  if (!/^https?:\/\//.test(address) || !URL.canParse(address)) throw new Error(`${option} needs a full address, such as http://localhost:3000.`);
  return new URL(address).origin;
}

function numberOf(check: string | undefined, count: number): number {
  if (check === undefined) throw new Error('--check is missing: the number of the check to turn into a test.');
  const n = Number(check);
  if (!/^\d+$/.test(check) || n < 1 || n > count) throw new Error(`--check needs a number from 1 to ${count}.`);
  return n;
}

function addressOf(app: string | undefined): string {
  if (app === undefined) throw new Error('--app is missing: the address where your app is running.');
  return originOf('--app', app);
}

export const plain = (title: string): string => title.replace(/\p{Cc}/gu, '');

function help(criteria: Criterion[], problem: string): string {
  const checks = criteria.map(({ title }, i) => `  ${i + 1}. ${plain(title)}`);
  return [problem, '', 'The checks of this pull request:', ...checks, '', 'Run for example:', '  npx @cashil/doubletake to-playwright --check 1 --app http://localhost:3000'].join('\n');
}

export function choiceFrom(criteria: Criterion[], { check, app }: Given): Choice {
  try {
    return { n: numberOf(check, criteria.length), url: addressOf(app) };
  } catch (error) {
    throw new Error(help(criteria, error instanceof Error ? error.message : String(error)), { cause: error });
  }
}
