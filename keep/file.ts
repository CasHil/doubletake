import path from 'node:path';
import type { Criterion, PageOptions } from '../format/criteria.ts';
import { PHONE } from '../action/film/take.ts';
import { quote } from './quote.ts';

const LONGEST_NAME = 60;

export function fileName(title: string, n: number): string {
  const words = title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  let name = words.shift()?.slice(0, LONGEST_NAME) ?? `criterion-${n}`;
  for (const word of words) {
    if (name.length + word.length >= LONGEST_NAME) break;
    name += `-${word}`;
  }
  return `${name}.spec.ts`;
}

function browserOptions({ phone, dark, locale }: PageOptions): string[] {
  return [
    ...(phone ? [`viewport: { width: ${PHONE.width}, height: ${PHONE.height} }`, 'hasTouch: true'] : []),
    ...(dark ? [`colorScheme: 'dark'`] : []),
    ...(locale ? [`locale: ${quote(locale)}`] : []),
  ];
}

const setupOptions = ({ phone, dark, locale }: PageOptions): string => {
  const options = [...(phone ? ['phone: true'] : []), ...(dark ? ['dark: true'] : []), ...(locale ? [`locale: ${quote(locale)}`] : [])];
  return options.length === 0 ? '{}' : `{ ${options.join(', ')} }`;
};

function importPath(from: string, to: string): string {
  const relative = path.relative(from, to).split(path.sep).join('/').replace(/\.ts$/, '');
  return relative.startsWith('.') ? relative : `./${relative}`;
}

export interface Kept {
  criterion: Criterion;
  lines: string[];
  answersOk: boolean;
  directory: string;
  setup: string | null;
}

export function testFile({ criterion, lines, answersOk, directory, setup }: Kept): string {
  const use = browserOptions(criterion.options);
  return [
    `import { expect, test } from '@playwright/test';`,
    ...(setup === null ? [] : [`import setup from ${quote(importPath(directory, setup))};`]),
    '',
    ...(use.length === 0 ? [] : [`test.use({ ${use.join(', ')} });`, '']),
    ...(setup === null ? [] : ['test.beforeEach(async ({ page, context, baseURL }) => {', `  await setup({ page, context, origin: baseURL ?? '', options: ${setupOptions(criterion.options)} });`, '});', '']),
    `test(${quote(criterion.title)}, async ({ page }) => {`,
    ...(answersOk ? ["  page.on('dialog', (dialog) => dialog.accept(dialog.defaultValue()));"] : []),
    `  await page.goto(${quote(criterion.path ?? '/')});`,
    ...lines.map((line) => `  ${line}`),
    '});',
    '',
  ].join('\n');
}
