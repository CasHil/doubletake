import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLOW_MORE, parseCriteria, parsePage, parseStep, type Criterion, type Step } from './criteria.ts';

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
  assert.deepEqual(stepOf('click "Move to "Ready""').args, ['Move to "Ready"']);
  assert.deepEqual(stepOf('type "a "b" c" into "d "e""').args, ['a "b" c', 'd "e"']);
  assert.deepEqual(stepOf('type "intitle:"tea"" into "Search"').args, ['intitle:"tea"', 'Search']);
  assert.deepEqual(stepOf('see "Total:".').args, ['Total:']);
  assert.deepEqual(stepOf('type "Total:" into "Name:"').args, ['Total:', 'Name:']);
  assert.match(errorOf('see "Total:", then see "Tax:"'), /says more than/);
  assert.deepEqual(stepOf('click `27" monitor`').args, ['27" monitor']);
  for (const two of ['not see "Saved" or "Done"', 'not see "Saved " and "Done"']) assert.match(errorOf(two), /says more than/, two);
  assert.match(errorOf('click Copy'), /in quotes/);
  assert.match(errorOf('wait a bit'), /wait 1s/);
});

await test('a stray "<!--" hides nothing up to the end of a later comment', () => {
  const two = '## Criteria\n1. First\n   Given /\n   - see "y"\n\nA stray STRAY stays.\n\n2. Second\n   Given /\n   - see "x"\n\n## Evidence\n<!-- note -->';
  for (const stray of ['`<!--`', '<!--', '`<!--` or `-->`']) {
    for (const body of [two.replace('STRAY', stray), `## Summary\nReads ${stray}.\n\n${two}`]) {
      const { criteria, problems } = parseCriteria(body);
      assert.deepEqual([criteria.map((c) => c.title), problems], [['First', 'Second'], []], body);
    }
  }
  assert.deepEqual(parseCriteria(`${two}\nUse \`-->\` to close.`.replace('STRAY', '`<!--`')).criteria.length, 2);
});

await test('a code block that is never closed is a problem when it hides criteria', () => {
  const real = '## Criteria\n1. Real\n   Given /\n   - see "y"';
  for (const body of ['## Criteria\n```\n1. Example\n', `## Summary\n~~~\ncode\n\n${real}`, `${real}\n\n\`\`\`\n2. Second`]) assert.match(parseCriteria(body).problems[0] ?? '', /never closed/, body);
  for (const body of [`${real}\n\n## Evidence\n\`\`\`\noutput`, real.replace('1. Real', '```js` is code\n1. Real')]) {
    const { criteria, problems } = parseCriteria(body);
    assert.deepEqual([criteria.map((c) => c.title), problems], [['Real'], []], body);
  }
});

const LIST = '1. Real\n   Given /\n   - see "x"';
const REAL = `## Criteria\n${LIST}`;
const EXAMPLE = '## Criteria\n1. Example\n   Given /\n   - see "old"\n';

await test('an example of the whole section, in a comment or a code block, is skipped', () => {
  for (const example of [`<!--\n${EXAMPLE}-->`, `<!--\n## Criteria\nNone: <why>\n-->`, `\`\`\`md\n${EXAMPLE}\`\`\``, `~~~\n${EXAMPLE}~~~`]) {
    const { criteria, problems } = parseCriteria(`${example}\n${REAL}`);
    assert.deepEqual([criteria.map((c) => c.title), problems], [['Real'], []], example);
  }
});

await test('a code block inside a list ends with the block or with the list', () => {
  for (const block of ['- ```sh\n  npm i\n  ```', '1. ```sh\n   npm i\n   ```', '* ~~~\n  npm i\n  ~~~', '- [ ] ```\n  npm i\n  ```', '- 1. ```\n     npm i\n     ```', '- ```sh\n  npm i\n', '- Run\n  ```\n  npm i\n  ```', '- Run\n    ```\n    npm i\n    ```', '- Run\n  ```\n  npm i']) {
    for (const body of [`## Summary\n${block}\n\n${REAL}\n\n## Evidence\n\`\`\`\noutput\n\`\`\``, `${REAL}\n\n${block}\n\n2. Second\n   Given /\n   - see "y"`]) {
      const { criteria, problems } = parseCriteria(body);
      assert.deepEqual([criteria[0]?.title, criteria.at(-1)?.steps.length, problems], ['Real', 1, []], body);
    }
  }
});

const titles = (body: string): string[] => parseCriteria(body).criteria.map((c) => c.title);

await test('a comment ends where GitHub ends it', () => {
  for (const hidden of ['<!--\nExample, see `<!--`:\n\n1. Example\n\n-->', '<!-- one\n```\n-->', '   <!--\n~~~\n   -->', '- Note\n  <!-- a\n\n  1. b -->']) assert.deepEqual(titles(`## Criteria\n${hidden}\n\n${LIST}`), ['Real'], hidden);
  for (const shown of ['Reads <!-- here.\n\nAnd --> there.', '```\n<!--\n```', '`<!--` and `-->`']) assert.deepEqual(titles(`${REAL}\n\n${shown}\n\n2. Second\n   Given /\n   - see "y"\n\n-->`), ['Real', 'Second'], shown);
  assert.match(parseCriteria(`## Criteria\n<!--\n${LIST}`).problems.join(), /never closed/);
});

await test('criteria in a code block are no criteria', () => {
  for (const end of ['', '\n', '\n\n## Evidence\n']) assert.match(parseCriteria(`## Criteria\n\`\`\`\n${LIST}\n\`\`\`${end}`).problems.join(), /no numbered criteria/);
});

await test('a second section, or "None:" next to a numbered list, is a problem', () => {
  assert.match(parseCriteria(`${REAL}\n\n${EXAMPLE}`).problems[0] ?? '', /more than one "## Criteria"/);
  for (const body of [`## Criteria\nNone: only tests.\n\n${LIST}`, `## Criteria\nNone:\n${LIST}`, `${REAL}\n\n  None: only tests.`]) {
    const { problems, none } = parseCriteria(body);
    assert.equal(none, null, body);
    assert.match(problems.join(), /both a numbered list and a "None:"/, body);
  }
});

await test('"None:" only counts as the first text of the section, with a reason of its own', () => {
  for (const above of ['Expect "Total"', '- The menu opens on a phone']) {
    const { problems, none } = parseCriteria(`## Criteria\n${above}\n\nNone: only tests.`);
    assert.equal(none, null, above);
    assert.match(problems.join(), /no numbered criteria/, above);
  }
  for (const body of ['   None: only CI', 'None:\nonly CI', '\n<!-- a note -->\nNone: only CI\nand its docs']) assert.equal(parseCriteria(`## Criteria\n${body}`).none, 'only CI', body);
  assert.match(parseCriteria('## Criteria\nNone: <why nothing a visitor sees changes>').problems.join(), /example text/);
});

await test('a page line is a path and its options, and anything else stops', () => {
  const read: [string, string, object][] = [
    ['/', '/', {}], ['/pricing (phone, dark, nl)', '/pricing', { phone: true, dark: true, locale: 'nl' }], ['/a?b=(c)&d=1#e', '/a?b=(c)&d=1#e', {}], ['/(shop)/cart', '/(shop)/cart', {}],
    ['`/pricing`', '/pricing', {}], ['`/wiki/Tea_(drink)`', '/wiki/Tea_(drink)', {}], ['`/wiki/Tea_(drink)` (phone)', '/wiki/Tea_(drink)', { phone: true }], ['/pricing  (phone) ', '/pricing', { phone: true }],
  ];
  for (const [line, path, options] of read) {
    for (const { path: found, options: chosen, error } of [first(one(line)), parsePage(line)]) assert.deepEqual([found, chosen, error], [path, options, null], line);
  }
  const unread = ['/pricing(phone)', '/wiki/Tea_(drink)', '/wiki/Tea_(drink) (phone)', '`/pricing`(phone)', '`/pricing(phone)', '`/pricing (phone)`', '`/pricing (phone, dark)`', '/pricing`(phone)', '`/pricing', '`/pricing`?a=1', '``/pricing``', '/pricing on a phone', '/pricing (phone) and dark', '/pricing phone', '/pricing (phone', '/pricing (phone) (dark)', 'the /pricing page', '/a b', '(phone)', ''];
  for (const line of unread) for (const { error } of [first(one(line)), parsePage(line)]) assert.match(error ?? '', /isn't a page Doubletake can open/, line);
  for (const line of ['Given I am an admin', 'Page: the start page']) assert.match(first(`${one('/')}\n   ${line}`).error ?? '', /isn't a page Doubletake can open/, line);
});

await test('a criterion has one page', () => {
  assert.match(first(`${one('/')}\n   Given /b (phone)\n   - see "y"`).error ?? '', /second page, "\/b"/);
});

await test('a step outside a numbered criterion is reported, and any other list is not', () => {
  const real = '1. Real\n   Given /\n   - see "y"';
  for (const body of ['## Criteria\nNone: only tests.\n- see "x"', `## Criteria\n- Then see "x"\n\n${real}`]) assert.match(parseCriteria(body).problems[0] ?? '', /before the first number/, body);
  assert.deepEqual(parseCriteria(`## Criteria\n- For the sale page\n\n${real}`).problems, []);
  assert.equal(parseCriteria('## Criteria\nNone: only tests.\n- One for the parser').none, 'only tests.');
  for (const loose of ['Then see "x"', 'Then see Copied', 'Then "x" is there', '<b>Then</b> see "x"', '- **Then** see "x"', 'Given /admin on a phone', 'given /admin', '- Given /admin', 'see "x"']) {
    assert.match(parseCriteria(`## Criteria\nNone: only tests.\n\n${loose}`).problems[0] ?? '', /before the first number/, loose);
    assert.match(parseCriteria(`## Criteria\n${loose}\n\n${real}`).problems[0] ?? '', /before the first number/, loose);
  }
  for (const wrapped of ['not "x" at all.', 'and see the docs.', 'given that nothing moves.', 'See #12.', 'Type names stay the same.', 'and "x" stays.', '<img', '<b>see</b> #12']) {
    assert.deepEqual(parseCriteria(`## Criteria\nNone: only tests,\n${wrapped}`).problems, [], wrapped);
  }
});

await test('a note below a step needs an empty line above it', () => {
  const step = '## Criteria\n1. Real\n   Given /\n   - see "Cart"\n';
  assert.equal(parseCriteria(`${step}\n   This is the new badge.`).criteria[0]?.error, null);
  assert.match(parseCriteria(`${step}   This is the new badge.`).criteria[0]?.error ?? '', /says more than this step can do/);
});

await test('a step inside a tag is still read', () => {
  const body = '## Criteria\n1. Real\n   Given /\n   <b>Then</b> not see "Error"';
  assert.match(parseCriteria(body).criteria[0]?.error ?? '', /start each step with a dash/);
  assert.equal(parseCriteria('## Criteria\n1. Real\n   Given /\n   - see "x"\n\n<img width="5"\n>').criteria[0]?.error, null);
});

await test('a step that says more than its verb can do is an error, never a shorter step', () => {
  const more = ['see no "Error"', 'see that "Assam" is gone', 'type "zzz" into "Search" and press Enter', 'click "+" 3 times', `click 'Save' next to "Assam"`, 'see "27" monitor"', 'not see picture "old-hero"', 'type into "Search" "tea"'];
  for (const step of more) assert.match(errorOf(step), /says more than this step can do/, step);
  assert.match(errorOf('wait 1,5s'), /wait 1s/);
  assert.match(errorOf('see ""'), /in quotes/);
  assert.match(errorOf('type "tea" into ""'), /in quotes/);
});

await test('small words around the text are fine', () => {
  const steps = ['click on the "Save" button', 'Click the link "Save".', 'type "tea" in the "Search" field', 'see the text "Copied" on the page', 'press the "Enter" key', 'go to the page "/pricing"', 'wait for 1s'];
  assert.deepEqual(steps.map((step) => stepOf(step).args), [['Save'], ['Save'], ['tea', 'Search'], ['Copied'], ['Enter'], ['/pricing'], [1000]]);
  assert.deepEqual(stepOf('see `27" monitor`').args, ['27" monitor']);
});

await test('a step can say in which row or card it looks', () => {
  const steps = ['click "Remove" in "Anna"', 'not see "Paid" in the row with "Anna"', 'type "5" into "Amount" in the "Anna" card', 'choose "L" from "Size" in the card of "Anna"', 'type "5" in "Anna"', 'see "Paid"'];
  assert.deepEqual(steps.map((step) => stepOf(step)).map((step) => [step.args, 'row' in step ? step.row : null]), [[['Remove'], 'Anna'], [['Paid'], 'Anna'], [['5', 'Amount'], 'Anna'], [['L', 'Size'], 'Anna'], [['5', 'Anna'], null], [['Paid'], null]]);
  for (const step of ['press "Enter" in "Anna"', 'scroll to "Paid" in "Anna"', 'see picture "tea" in "Anna"', 'click "Remove" "Anna"', 'click "Remove" in "Anna" in "Friends"', 'click "Remove" next to "Anna"']) assert.match(errorOf(step), /says more than this step can do/, step);
  assert.match(errorOf('see "Paid" in ""'), /in quotes/);
});

await test('"see" can name a state', () => {
  const steps = ['see "Send" disabled', 'see the "Notes" tab selected', 'see "Search" is focused', 'see "Pay" disabled in "Anna"', 'see "disabled"'];
  assert.deepEqual(steps.map((step) => stepOf(step)).map((step) => ['state' in step ? step.state : null, 'row' in step ? step.row : null]), [['disabled', null], ['selected', null], ['focused', null], ['disabled', 'Anna'], [null, null]]);
  for (const step of ['see "Send" enabled', 'not see "Send" disabled', 'click "Send" disabled', 'see "Send" disabled focused']) assert.match(errorOf(step), /says more than this step can do/, step);
});

await test('a line under a step belongs to it, and a step without a dash is an error', () => {
  assert.deepEqual(first(`${one('/', 'click')}\n     "Save"`).steps.map((step) => step.args), [['Save']]);
  assert.match(first(`${one('/')}\n     and not see "Error"`).error ?? '', /says more/);
  assert.match(first(`${one('/')}\n\n   And see "Undo"`).error ?? '', /start each step with a dash/);
  assert.equal(first(`${one('/')}\n   + see "y"\n\nA note in between.`).steps.length, 2);
});

await test('another block right under a step does not belong to it', () => {
  for (const line of ['</details>', '<img src="/a.png">', '---', '***', '___', '===', '> A quote', '| A | table |', '### More', '![After](/a.png)', 'https://example.com/clip.mp4', '```\nsee "y"\n```']) {
    const { error, steps } = first(`${one('/')}\n${line}\n`);
    assert.deepEqual([error, steps.length], [null, 1], line);
  }
});

await test('a page or a step that cannot be read is an error, never skipped', () => {
  for (const line of ['Given /admin on a phone', 'Given /admin (phone) and dark', 'Given the /admin page', 'Given I am an admin', 'Page: the start page']) {
    assert.match(first(`## Criteria\n1. A\n   Given /\n   ${line}\n   - see "x"`).error ?? '', /isn't a page Doubletake can open/, line);
    assert.match(first(`## Criteria\n1. A\n   ${line}\n   - see "x"`).error ?? '', /isn't a page Doubletake can open/, line);
  }
  for (const line of ['But not see "Error"', 'Then: see "Total"', '**Then** see "Total"', '• see "Total"', '> see "Total"', '| see "Total" |', '### Then see "Total"', '(see "Total")', '– see "Total"', '[ ] see "Total"', '1) see "Total"', 'Expect "Total"', 'The page says “Total”', 'then, `Total`', '_see_ Total']) {
    for (const body of [`${one('/')}\n\n   ${line}`, `## Criteria\n1. A\n   Given /\n   ${line}\n   - see "x"`]) assert.notEqual(parseCriteria(body).criteria.every(({ error }) => error === null), true, body);
  }
  for (const line of ['A note in between.', 'This one is `kept`: watch the clip.', '<img alt="After" src="/a.png">', '![The "After" picture](/a.png)']) assert.equal(first(`${one('/')}\n\n   ${line}`).error, null, line);
  assert.equal(stepOf('But not see "Error"').verb, 'not see');
});

await test('a criterion has one page, and each criterion its own number', () => {
  const { criteria } = parseCriteria(`${REAL}\n\n**2. On a phone**\n   Given / (phone)\n   - see "x"`);
  assert.deepEqual(criteria.map((c) => [c.title, c.options.phone]), [['Real', undefined], ['On a phone', true]]);
  assert.match(first(`${REAL}\n\n**On a phone**\n   Given /b (phone)\n   - see "x"`).error ?? '', /second page, "\/b"/);
  assert.match(parseCriteria(`## Criteria\nGiven /a\n- see "x"\n\n${LIST}`).problems[0] ?? '', /before the first number/);
});

await test('a comment that starts a line and mentions "<!--" hides its example up to the first "-->"', () => {
  const body = '## Criteria\n<!--\nExample, see `<!--`:\n1. Example\n   Given /\n   - see "x"\n-->\n1. Real\n   Given /\n   - see "y"';
  const { criteria } = parseCriteria(body);
  assert.deepEqual(criteria.map((c) => c.steps.map((s) => s.source)), [['see "y"']]);
});

await test('criteria in a code block that ends the description say there are no numbered criteria', () => {
  for (const body of ['## Criteria\n```\n1. x\n```', '## Criteria\n```\n1. x\n```\n', '## Criteria']) {
    assert.match(parseCriteria(body).problems[0] ?? '', /no numbered criteria/, body);
  }
});

await test('a stray "<!--" in a list with no blank lines hides no criterion', () => {
  const compact = '## Criteria\n1. First\n   Given /\n   - see "y"\n   Reads <!-- here.\n2. Second\n   Given /\n   - see "x"\n<!-- note -->';
  assert.deepEqual(parseCriteria(compact).criteria.length, 2);
  const steps = parseCriteria('## Criteria\n1. First\n   Given /\n   - see "y"\n   - not see "<!--"\n   - not see "-->"');
  assert.deepEqual(steps.criteria.length, 1);
  assert.match(JSON.stringify(steps.criteria), /<!--/);
});

await test('a block under a step ends where its criterion ends', () => {
  for (const [open, close] of [['~~~', '~~~'], ['```', '```'], ['<!--', '-->']]) {
    const body = `## Criteria\n1. First\n   Given /\n   - see "y"\n   ${open}\n   output\n2. Second\n   Given /\n   - see "x"\n\n## Evidence\n${open}\nnpm test\n${close}`;
    assert.deepEqual([titles(body), parseCriteria(body).problems], [['First', 'Second'], []], body);
  }
});

await test('a comment inside a line leaves the rest of that line', () => {
  const { criteria, problems } = parseCriteria('## Criteria\n1. Real <!-- b\n   c --> title\n   Given / <!-- d --> (phone)\n   - <!-- e --> see <!-- f --> "x"');
  assert.deepEqual([criteria.map((c) => [c.title, c.options, c.steps.map((step) => step.source)]), problems], [[['Real  title', { phone: true }, ['see  "x"']]], []]);
});

await test('only a "## " heading ends the section', () => {
  for (const between of ['# Notes', 'These need an account:\n---', 'These need an account:\n===', '### Notes']) {
    const body = `${REAL}\n\n${between}\n\n2. Second\n   Given /\n   - see "y"`;
    assert.deepEqual([titles(body), parseCriteria(body).problems], [['Real', 'Second'], []], between);
  }
  for (const divider of ['---', '\n---', '===']) assert.deepEqual(parseCriteria(`## Criteria\nNone: only CI changes.\n${divider}\n## Evidence`), { criteria: [], problems: [], none: 'only CI changes.' }, divider);
});
