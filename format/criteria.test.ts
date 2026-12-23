import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLOW_MORE, parseCriteria, parseStep, type Criterion, type Step } from './criteria.ts';

function first(body: string): Criterion {
  const criterion = parseCriteria(body).criteria[0];
  assert.ok(criterion);
  return criterion;
}

function stepOf(source: string): Step {
  const step = parseStep(source);
  assert.ok(!('error' in step));
  return step;
}

function errorOf(source: string): string {
  const step = parseStep(source);
  assert.ok('error' in step);
  return step.error;
}

const one = (given: string, step = 'see "x"'): string => `## Criteria\n1. A\n   Given ${given}\n   - ${step}`;

const list = (count: number): string => '## Criteria\n' + Array.from({ length: count }, (_, i) => `${i + 1}. C\n   Given /\n   - see "x"`).join('\n');

await test('reads titles, pages, options and steps, and stops at the next heading', () => {
  const { criteria, problems } = parseCriteria(`## Summary

One line.

## Criteria

1. **The copy button confirms the copy**
   Given /
   - When click "Copy"
   - Then see "Copied"

2. Dutch on a phone
   Page: \`/work\` (phone, nl)
   - scroll to “Werkervaring”
   - wait 1s

## Evidence

3. Not a criterion
`);
  assert.deepEqual(problems, []);
  assert.deepEqual(
    criteria.map((c) => ({ title: c.title, path: c.path, options: c.options, error: c.error, steps: c.steps.map((s) => [s.verb, s.args]) })),
    [
      { title: 'The copy button confirms the copy', path: '/', options: {}, error: null, steps: [['click', ['Copy']], ['see', ['Copied']]] },
      { title: 'Dutch on a phone', path: '/work', options: { phone: true, locale: 'nl' }, error: null, steps: [['scroll to', ['Werkervaring']], ['wait', [1000]]] },
    ],
  );
});

await test('any language is a page option, and an unknown word is an error', () => {
  assert.deepEqual(first(one('/ (dark, pt-BR, kept)')).options, { dark: true, kept: true, locale: 'pt-BR' });
  assert.match(first(one('/ (tablet)')).error ?? '', /Unknown page option "tablet"/);
});

await test('a page is a path in the app, never another site', () => {
  assert.match(first(one('https://example.com')).error ?? '', /starting with one \//);
  assert.match(first(one('//example.com')).error ?? '', /starting with one \//);
});

await test('a broken criterion carries its own error', () => {
  assert.match(first('## Criteria\n1. A\n   - see "x"').error ?? '', /No "Given" line/);
  assert.match(first('## Criteria\n1. A\n   Given /').error ?? '', /No steps/);
  assert.match(first(one('/', 'dance "x"')).error ?? '', /Unknown step/);
});

await test('more than three criteria is a problem, unless the description allows it', () => {
  assert.deepEqual(parseCriteria(list(3)).problems, []);
  assert.match(parseCriteria(list(4)).problems[0] ?? '', /looks like two changes/);
  assert.deepEqual(parseCriteria(`${list(4)}\n${ALLOW_MORE}`).problems, []);
});

await test('a missing or empty section is a problem, and "None:" needs a reason', () => {
  assert.match(parseCriteria('## Summary\nx').problems[0] ?? '', /No "## Criteria"/);
  assert.match(parseCriteria('## Criteria\n\nSee the tests.\n').problems[0] ?? '', /no numbered criteria/);
  assert.deepEqual(parseCriteria('## Criteria\n\nNone: only CI changes.\n'), { criteria: [], problems: [], none: 'only CI changes.' });
});

await test('an example inside a comment, over several lines, is not a criterion', () => {
  const { criteria } = parseCriteria('## Criteria\n<!--\n1. Example\n   Given /\n   - see "x"\n-->\n1. Real\n   Given /\n   - see "y"');
  assert.deepEqual(criteria.map((c) => c.title), ['Real']);
});

await test('a stray "<!--" in the text hides no criterion', () => {
  const { criteria } = parseCriteria('## Criteria\n1. First\n   Given /\n   - see "y"\n\nA stray `<!--` stays.\n\n2. Second\n   Given /\n   - see "x"');
  assert.deepEqual(criteria.map((c) => c.title), ['First', 'Second']);
});

await test('steps need their text in quotes, and a wait is at most five seconds', () => {
  assert.deepEqual(stepOf('type "hi" into "Search"').args, ['hi', 'Search']);
  assert.equal(stepOf('not see "Copied"').verb, 'not see');
  assert.equal(stepOf('Then see picture "hero-dark"').verb, 'see picture');
  assert.deepEqual(stepOf('wait 60s').args, [5000]);
  assert.match(errorOf('click Copy'), /in quotes/);
  assert.match(errorOf('wait a bit'), /wait 1s/);
});
