import assert from 'node:assert/strict';
import test from 'node:test';
import { parseVersions } from './versions.ts';

const version = (n: number, title: string, given = `/?variant=${n}`): string => `${n}. ${title}\n   Given ${given}\n   - see "€20 each"\n`;
const described = (...versions: string[]): string => `## Summary\n\nThree ways.\n\n## Versions\n\n${versions.join('\n')}`;
const problemIn = (...versions: string[]): string => parseVersions(described(...versions))?.problems.join(' ') ?? '';

await test('a description without the section offers nothing to pick from', () => {
  assert.equal(parseVersions(`## Criteria\n\n${version(1, 'Type it')}`), null);
  assert.equal(parseVersions(`\`\`\`\n${described(version(1, 'Type it'))}\n\`\`\``), null);
});

await test('reads each version like a criterion, with its own page and steps', () => {
  const asked = parseVersions(described(version(1, 'Type it'), version(2, 'Count up'), version(3, 'Tap a number')).replaceAll('\n', '\r\n'));
  assert.deepEqual(asked?.problems, []);
  assert.deepEqual(asked.criteria.map(({ title, path, error }) => [title, path, error]), [
    ['Type it', '/?variant=1', null], ['Count up', '/?variant=2', null], ['Tap a number', '/?variant=3', null],
  ]);
});

await test('says what is wrong with versions nobody can pick between', () => {
  assert.match(problemIn(), /has 0 numbered versions\. Give two or three/);
  assert.match(problemIn(version(1, 'Type it')), /has 1 numbered/);
  assert.match(problemIn(...[1, 2, 3, 4].map((n) => version(n, 'One'))), /has 4 numbered/);
  assert.match(problemIn(version(1, 'Type it', '/ (phone)'), version(2, 'Count up')), /same screen/);
  assert.match(problemIn('see "Anna"', version(1, 'One'), version(2, 'Two')), /comes before the first number/);
  assert.match(problemIn(version(1, 'One'), version(2, 'Two'), '## Versions\n'), /more than one/);
});

await test('says so when an unclosed code block or comment hides a version, or the whole section', () => {
  const three = [version(1, 'One'), version(2, 'Two'), version(3, 'Three')] as const;
  for (const opening of ['```', '<!--']) {
    assert.match(problemIn(three[0], three[1], opening, three[2]), /in or above the versions is never closed/);
    assert.match(parseVersions(`${opening}\n${described(...three)}`)?.problems.join(' ') ?? '', /in or above the versions is never closed/);
  }
});

await test('leaves criteria alone next to a list of other versions, and says so when both can be played', () => {
  const criteria = `## Criteria\n\n${version(1, 'Split the bill')}\n`;
  for (const other of ['- zod 3.1.0 to 3.2.0', '1. zod 3.2.0\n2. knip 5.1.0', '| zod | 3.2.0 |']) {
    assert.equal(parseVersions(`${criteria}\n## Versions\n\n${other}`), null);
    assert.equal(parseVersions(`## Criteria\n\nNone: only packages.\n\n## Versions\n\n${other}`), null);
  }
  assert.match(parseVersions(`${criteria}\n${described(version(1, 'One'), version(2, 'Two'))}`)?.problems.join(' ') ?? '', /both "## Criteria" and "## Versions"/);
});
