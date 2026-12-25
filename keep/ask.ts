import { createInterface } from 'node:readline/promises';
import type { Criterion } from '../format/criteria.ts';

const EXAMPLE = 'http://localhost:3000';
const COMMON = [3000, 5173, 4173, 4200, 4321, 8000, 8080].map((port) => `http://localhost:${port}`);
const ANSWERS_WITHIN = 1000;

export type Ask = (question: string) => Promise<string>;

export interface Given {
  criterion: string | undefined;
  appUrl: string | undefined;
}

export interface Choice {
  n: number;
  url: string;
}

export function originOf(option: string, address: string): string {
  const full = /^[\w.-]+:\d+(\/|$)/.test(address) ? `http://${address}` : address;
  if (!/^https?:\/\//.test(full) || !URL.canParse(full)) throw new Error(`${option} needs an address, such as ${EXAMPLE}.`);
  return new URL(full).origin;
}

function numberOf(option: string, answer: string, count: number): number {
  const n = Number(answer);
  if (!Number.isInteger(n) || n < 1 || n > count) throw new Error(`${option} needs a number from 1 to ${count}.`);
  return n;
}

const listOf = (criteria: Criterion[]): string => criteria.map(({ title }, i) => `  ${i + 1}. ${title.replace(/\p{Cc}/gu, '')}`).join('\n');

async function servesPage(address: string): Promise<boolean> {
  try {
    const answer = await fetch(address, { signal: AbortSignal.timeout(ANSWERS_WITHIN) });
    await answer.body?.cancel();
    return answer.headers.get('content-type')?.includes('text/html') ?? false;
  } catch {
    return false;
  }
}

export async function onlyAppIn(addresses: string[]): Promise<string | null> {
  const serves = await Promise.all(addresses.map(servesPage));
  const [found, another] = addresses.filter((_, i) => serves[i]);
  return found !== undefined && another === undefined ? found : null;
}

async function untilValid<T>(ask: Ask, question: string, read: (answer: string) => T): Promise<T> {
  let prompt = question;
  for (;;) {
    const answer = (await ask(prompt)).trim();
    try {
      return read(answer);
    } catch (error) {
      prompt = `${error instanceof Error ? error.message : String(error)}\n${question}`;
    }
  }
}

function whatIsMissing(criteria: Criterion[], n: number | null): string {
  const list = n === null ? `This pull request has ${criteria.length} criteria:\n\n${listOf(criteria)}\n\nSay which one, and where your app is running` : 'Say where your app is running';
  return `${list}, such as:\n\n  npx @cashil/doubletake to-playwright --criterion ${n ?? 1} --app-url ${EXAMPLE}`;
}

export async function choose(criteria: Criterion[], given: Given, ask: Ask | null, addresses = COMMON): Promise<Choice> {
  const only = criteria.length === 1 ? 1 : null;
  const n = given.criterion === undefined ? only : numberOf('--criterion', given.criterion, criteria.length);
  const url = given.appUrl === undefined ? null : originOf('--app-url', given.appUrl);
  if (n !== null && url !== null) return { n, url };
  if (ask === null) throw new Error(whatIsMissing(criteria, n));
  return {
    n: n ?? await untilValid(ask, `This pull request has ${criteria.length} criteria:\n\n${listOf(criteria)}\n\nWhich one should become a Playwright test? `, (answer) => numberOf('This', answer, criteria.length)),
    url: url ?? await askAddress(ask, addresses),
  };
}

async function askAddress(ask: Ask, addresses: string[]): Promise<string> {
  const running = await onlyAppIn(addresses);
  const hint = running === null ? `such as ${EXAMPLE}` : `press Enter for ${running}`;
  return untilValid(ask, `Where is your app running? (${hint}) `, (answer) => originOf('This', answer === '' && running !== null ? running : answer));
}

export async function withTerminal<T>(use: (ask: Ask | null) => Promise<T>): Promise<T> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return use(null);
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const closed = new AbortController();
  terminal.once('close', () => { closed.abort(); });
  try {
    return await use((question) => terminal.question(question, { signal: closed.signal }));
  } catch (error) {
    throw closed.signal.aborted ? new Error('\nStopped. Nothing was written.', { cause: error }) : error;
  } finally {
    terminal.close();
  }
}
