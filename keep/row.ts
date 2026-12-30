import type { Page } from 'playwright';
import { markedRow } from '../action/steps/find-row.ts';
import { areaOf } from '../action/steps/row.ts';
import { inAnySpelling, spellingPattern } from '../action/steps/spellings.ts';
import { type Candidate, pointsAt } from './candidate.ts';
import { quote, written } from './quote.ts';

const ROLES = ['row', 'listitem', 'article', 'option', 'treeitem'] as const;

const wholeText = (name: string | RegExp): string | RegExp => (typeof name === 'string' ? name : new RegExp(String.raw`^\s*${name.source}\s*$`, 'u'));

function withName({ code, locator }: Candidate, page: Page, row: string): Candidate[] {
  const name = inAnySpelling(row);
  const whole = wholeText(name);
  const own = `xpath=self::*[text()[normalize-space()="${row}"]]`;
  const asWord = new RegExp(`(?<![\\p{L}\\p{N}])${spellingPattern(row)}(?![\\p{L}\\p{N}])`, 'u');
  return [
    { code: `${code}.filter({ hasText: ${written(name)} })`, locator: locator.filter({ hasText: name }) },
    { code: `${code}.filter({ has: page.getByText(${written(whole)}, { exact: true }) })`, locator: locator.filter({ has: page.getByText(whole, { exact: true }) }) },
    ...(row.includes('"') ? [] : [{ code: `${code}.locator(${quote(own)})`, locator: locator.locator(own) }]),
    { code: `${code}.filter({ hasText: ${written(asWord)} })`, locator: locator.filter({ hasText: asWord }) },
  ];
}

export async function rowCandidate(page: Page, row: string): Promise<Candidate> {
  await areaOf(page, row);
  const target = markedRow(page);
  const [tag, names] = await target.evaluate((el): [string, string[]] => [el.localName, [...el.classList].map((name) => CSS.escape(name))]);
  const selectors = [...names.map((one) => `${tag}.${one}`), ...(tag.includes('-') ? [tag] : [])];
  const kinds = [
    ...ROLES.map((role) => ({ code: `page.getByRole('${role}')`, locator: page.getByRole(role) })),
    ...selectors.map((selector) => ({ code: `page.locator(${quote(selector)})`, locator: page.locator(selector) })),
  ];
  for (const one of kinds.flatMap((kind) => withName(kind, page, row))) if (await pointsAt(one.locator, target)) return one;
  throw new Error(`Can't translate \`in "${row}"\`: Playwright has no short way to find that row or card. It helps when it has a role, such as \`listitem\`, or a class, and a text that no other one has.`);
}
