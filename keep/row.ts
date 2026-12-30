import type { Page } from 'playwright';
import { markedRow } from '../action/steps/find-row.ts';
import { areaOf } from '../action/steps/row.ts';
import { inAnySpelling } from '../action/steps/spellings.ts';
import { type Candidate, pointsAt } from './candidate.ts';
import { quote, written } from './quote.ts';

const ROLES = ['row', 'listitem', 'article', 'option', 'treeitem'] as const;

const wholeText = (name: string | RegExp): string | RegExp => (typeof name === 'string' ? name : new RegExp(String.raw`^\s*${name.source}\s*$`, 'u'));

export async function rowCandidate(page: Page, row: string): Promise<Candidate> {
  await areaOf(page, row);
  const target = markedRow(page);
  const [tag, names] = await target.evaluate((el): [string, string[]] => [el.localName, [...el.classList].map((name) => CSS.escape(name))]);
  const name = inAnySpelling(row);
  const whole = wholeText(name);
  const kinds = [
    ...ROLES.map((role) => ({ code: `page.getByRole('${role}')`, locator: page.getByRole(role) })),
    ...names.map((one) => `${tag}.${one}`).map((selector) => ({ code: `page.locator(${quote(selector)})`, locator: page.locator(selector) })),
  ];
  for (const { code, locator } of kinds) {
    const said = { code: `${code}.filter({ hasText: ${written(name)} })`, locator: locator.filter({ hasText: name }) };
    const exactly = { code: `${code}.filter({ has: page.getByText(${written(whole)}, { exact: true }) })`, locator: locator.filter({ has: page.getByText(whole, { exact: true }) }) };
    for (const one of [said, exactly]) if (await pointsAt(one.locator, target)) return one;
  }
  throw new Error(`Can't translate \`in "${row}"\`: Playwright has no short way to find that row or card. A role such as \`listitem\` or a class of its own on it helps.`);
}
